"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getUserRole } from "@/lib/supabase/auth-cache";
import { formatDbError } from "@/lib/supabase/db-errors";
import {
  NUMBERED_MATTER_FOLDERS,
  normalizeSearchText,
} from "@/lib/crm/constants";
import {
  collectDescendantFolderIds,
  getFolderDepth,
  getFolderPathString,
  MAX_FOLDER_DEPTH,
} from "@/lib/documents/search";
import type { CrmActionResult } from "./clients";
import type {
  DocumentFolder,
  DocumentSortOption,
  FolderStructureMode,
} from "@/types/database";

const MISSING_007_MSG =
  "Ejecuta primero la migración supabase/migrations/007_documents_complete.sql en Supabase SQL Editor para habilitar carpetas jerárquicas y papelera de documentos.";

function isMissingSchemaError(
  err: { code?: string; message?: string } | null
): boolean {
  if (!err) return false;
  const code = err.code ?? "";
  const msg = (err.message ?? "").toLowerCase();
  return (
    code === "42703" ||
    code === "42P01" ||
    code === "PGRST204" ||
    code === "PGRST205" ||
    msg.includes("column") ||
    msg.includes("does not exist") ||
    msg.includes("schema cache")
  );
}

async function requireVerifiedLawyer() {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { supabase, user: null, error: "Tu sesión ha expirado." };
  if ((await getUserRole(supabase, user.id)) !== "lawyer") {
    return { supabase, user: null, error: "Acción reservada al despacho." };
  }
  if (!user.email_confirmed_at) {
    return {
      supabase,
      user: null,
      error: "Verifica tu correo electrónico antes de modificar documentos.",
    };
  }
  return { supabase, user, error: null };
}

/** Envía un documento a la papelera durante 30 días */
export async function trashDocumentAction(
  documentId: string,
  matterId?: string | null
): Promise<CrmActionResult> {
  const { supabase, user, error: authErr } = await requireVerifiedLawyer();
  if (!user || authErr) return { ok: false, error: authErr ?? "Sesión no válida." };

  const { error } = await supabase
    .from("documents")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", documentId)
    .eq("user_id", user.id);

  if (error) {
    if (isMissingSchemaError(error)) {
      return deleteDocumentPermanentlyAction(documentId, matterId);
    }
    return {
      ok: false,
      error: formatDbError("No se pudo enviar el documento a la papelera.", error),
    };
  }

  revalidatePath("/app");
  revalidatePath("/app/documentos");
  if (matterId) revalidatePath(`/app/expedientes/${matterId}`);
  revalidatePath("/portal/documentos");
  return { ok: true };
}

/** Recupera un documento de la papelera a su sitio original */
export async function restoreDocumentAction(
  documentId: string,
  matterId?: string | null
): Promise<CrmActionResult> {
  const { supabase, user, error: authErr } = await requireVerifiedLawyer();
  if (!user || authErr) return { ok: false, error: authErr ?? "Sesión no válida." };

  const { error } = await supabase
    .from("documents")
    .update({ deleted_at: null })
    .eq("id", documentId)
    .eq("user_id", user.id);

  if (error) {
    return {
      ok: false,
      error: formatDbError("No se pudo recuperar el documento.", error),
    };
  }

  revalidatePath("/app");
  revalidatePath("/app/documentos");
  if (matterId) revalidatePath(`/app/expedientes/${matterId}`);
  revalidatePath("/portal/documentos");
  return { ok: true };
}

/** Borra definitivamente un documento (almacenamiento + fila) */
export async function deleteDocumentPermanentlyAction(
  documentId: string,
  matterId?: string | null
): Promise<CrmActionResult> {
  const { supabase, user, error: authErr } = await requireVerifiedLawyer();
  if (!user || authErr) return { ok: false, error: authErr ?? "Sesión no válida." };

  const { data: doc } = await supabase
    .from("documents")
    .select("id, storage_path")
    .eq("id", documentId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (!doc) {
    return { ok: false, error: "Documento no encontrado." };
  }

  await supabase.storage.from("documents").remove([doc.storage_path]);
  const { error } = await supabase
    .from("documents")
    .delete()
    .eq("id", documentId)
    .eq("user_id", user.id);

  if (error) {
    return {
      ok: false,
      error: formatDbError("No se pudo eliminar definitivamente el documento.", error),
    };
  }

  revalidatePath("/app");
  revalidatePath("/app/documentos");
  if (matterId) revalidatePath(`/app/expedientes/${matterId}`);
  return { ok: true };
}

/** Vacía la papelera de documentos definitivamente */
export async function emptyDocumentTrashAction(): Promise<
  CrmActionResult<{ deletedCount: number }>
> {
  const { supabase, user, error: authErr } = await requireVerifiedLawyer();
  if (!user || authErr) return { ok: false, error: authErr ?? "Sesión no válida." };

  const { data: trashed, error: listErr } = await supabase
    .from("documents")
    .select("id, storage_path")
    .eq("user_id", user.id)
    .not("deleted_at", "is", null);

  if (listErr) {
    if (isMissingSchemaError(listErr)) return { ok: false, error: MISSING_007_MSG };
    return {
      ok: false,
      error: formatDbError("No se pudo leer la papelera.", listErr),
    };
  }

  const rows = trashed ?? [];
  if (rows.length === 0) {
    return { ok: true, data: { deletedCount: 0 } };
  }

  const paths = rows.map((r) => r.storage_path).filter(Boolean);
  if (paths.length > 0) {
    await supabase.storage.from("documents").remove(paths);
  }

  const { error: delErr } = await supabase
    .from("documents")
    .delete()
    .in(
      "id",
      rows.map((r) => r.id)
    )
    .eq("user_id", user.id);

  if (delErr) {
    return {
      ok: false,
      error: formatDbError("No se pudo vaciar la papelera.", delErr),
    };
  }

  revalidatePath("/app/documentos");
  return { ok: true, data: { deletedCount: rows.length } };
}

/** Crea una carpeta (o subcarpeta hasta 8 niveles) dentro de un expediente */
export async function createDocumentFolderAction(
  matterId: string,
  name: string,
  parentId?: string | null
): Promise<CrmActionResult<{ id: string }>> {
  const cleanName = name.trim().slice(0, 80);
  if (cleanName.length < 1) {
    return { ok: false, error: "Escribe un nombre para la carpeta." };
  }

  const { supabase, user, error: authErr } = await requireVerifiedLawyer();
  if (!user || authErr) return { ok: false, error: authErr ?? "Sesión no válida." };

  const { data: existing, error: listErr } = await supabase
    .from("document_folders")
    .select("*")
    .eq("matter_id", matterId)
    .eq("user_id", user.id);

  if (listErr) {
    if (isMissingSchemaError(listErr)) return { ok: false, error: MISSING_007_MSG };
    return {
      ok: false,
      error: formatDbError("No se pudieron consultar las carpetas.", listErr),
    };
  }

  const folders = (existing ?? []) as DocumentFolder[];
  const resolvedParent = parentId || null;

  if (resolvedParent) {
    const parentDepth = getFolderDepth(resolvedParent, folders);
    if (parentDepth >= MAX_FOLDER_DEPTH) {
      return {
        ok: false,
        error: `No se pueden anidar más de ${MAX_FOLDER_DEPTH} niveles de carpetas.`,
      };
    }
  }

  const duplicate = folders.find(
    (f) =>
      (f.parent_id ?? null) === resolvedParent &&
      normalizeSearchText(f.name) === normalizeSearchText(cleanName)
  );
  if (duplicate) {
    return {
      ok: false,
      error: `Ya existe una carpeta llamada «${cleanName}» en este nivel.`,
    };
  }

  const { data: created, error } = await supabase
    .from("document_folders")
    .insert({
      user_id: user.id,
      matter_id: matterId,
      parent_id: resolvedParent,
      name: cleanName,
      position: folders.length,
    })
    .select("id")
    .single();

  if (error || !created) {
    return {
      ok: false,
      error: formatDbError("No se pudo crear la carpeta.", error),
    };
  }

  revalidatePath(`/app/expedientes/${matterId}`);
  revalidatePath("/app/documentos");
  return { ok: true, data: { id: created.id } };
}

/** Renombra una carpeta y sincroniza el texto legible de sus documentos */
export async function renameDocumentFolderAction(
  folderId: string,
  newName: string,
  matterId: string
): Promise<CrmActionResult> {
  const cleanName = newName.trim().slice(0, 80);
  if (!cleanName) {
    return { ok: false, error: "Escribe el nuevo nombre de la carpeta." };
  }

  const { supabase, user, error: authErr } = await requireVerifiedLawyer();
  if (!user || authErr) return { ok: false, error: authErr ?? "Sesión no válida." };

  const { error } = await supabase
    .from("document_folders")
    .update({ name: cleanName })
    .eq("id", folderId)
    .eq("user_id", user.id);

  if (error) {
    if (isMissingSchemaError(error)) return { ok: false, error: MISSING_007_MSG };
    return {
      ok: false,
      error: formatDbError("No se pudo renombrar la carpeta.", error),
    };
  }

  // Actualizar etiqueta de ruta `folder` en documentos afectados
  const { data: allFolders } = await supabase
    .from("document_folders")
    .select("*")
    .eq("matter_id", matterId)
    .eq("user_id", user.id);

  if (allFolders) {
    const folders = allFolders as DocumentFolder[];
    const affected = collectDescendantFolderIds(folderId, folders);
    for (const fid of affected) {
      const label = getFolderPathString(fid, folders) || cleanName;
      await supabase
        .from("documents")
        .update({ folder: label })
        .eq("folder_id", fid)
        .eq("user_id", user.id);
    }
  }

  revalidatePath(`/app/expedientes/${matterId}`);
  revalidatePath("/app/documentos");
  return { ok: true };
}

/** Mueve una carpeta a otra carpeta padre (o a la raíz si newParentId es null) */
export async function moveDocumentFolderAction(
  folderId: string,
  newParentId: string | null,
  matterId: string
): Promise<CrmActionResult> {
  const { supabase, user, error: authErr } = await requireVerifiedLawyer();
  if (!user || authErr) return { ok: false, error: authErr ?? "Sesión no válida." };

  const { data: allFolders, error: listErr } = await supabase
    .from("document_folders")
    .select("*")
    .eq("matter_id", matterId)
    .eq("user_id", user.id);

  if (listErr) {
    if (isMissingSchemaError(listErr)) return { ok: false, error: MISSING_007_MSG };
    return { ok: false, error: formatDbError("Error leyendo carpetas.", listErr) };
  }

  const folders = (allFolders ?? []) as DocumentFolder[];
  const descendants = collectDescendantFolderIds(folderId, folders);
  if (newParentId && descendants.has(newParentId)) {
    return {
      ok: false,
      error: "No puedes mover una carpeta dentro de sí misma ni de una subcarpeta suya.",
    };
  }

  // Calcular profundidad máxima del subárbol para respetar el límite de 8 niveles
  let maxSubtreeOffset = 0;
  const baseDepth = getFolderDepth(folderId, folders);
  for (const id of descendants) {
    const d = getFolderDepth(id, folders) - baseDepth;
    if (d > maxSubtreeOffset) maxSubtreeOffset = d;
  }
  const targetParentDepth = newParentId ? getFolderDepth(newParentId, folders) : 0;
  if (targetParentDepth + 1 + maxSubtreeOffset > MAX_FOLDER_DEPTH) {
    return {
      ok: false,
      error: `Ese movimiento superaría el límite de ${MAX_FOLDER_DEPTH} niveles.`,
    };
  }

  const { error } = await supabase
    .from("document_folders")
    .update({ parent_id: newParentId || null })
    .eq("id", folderId)
    .eq("user_id", user.id);

  if (error) {
    return {
      ok: false,
      error: formatDbError("No se pudo mover la carpeta.", error),
    };
  }

  const updatedFolders = folders.map((f) =>
    f.id === folderId ? { ...f, parent_id: newParentId || null } : f
  );
  for (const fid of descendants) {
    const label = getFolderPathString(fid, updatedFolders) || "General";
    await supabase
      .from("documents")
      .update({ folder: label })
      .eq("folder_id", fid)
      .eq("user_id", user.id);
  }

  revalidatePath(`/app/expedientes/${matterId}`);
  revalidatePath("/app/documentos");
  return { ok: true };
}

/**
 * Quita una carpeta SIN borrar ningún documento ni subcarpeta:
 * todo lo que había dentro sube a la carpeta padre (o a la raíz del expediente).
 */
export async function deleteDocumentFolderAction(
  folderId: string,
  matterId: string
): Promise<CrmActionResult> {
  const { supabase, user, error: authErr } = await requireVerifiedLawyer();
  if (!user || authErr) return { ok: false, error: authErr ?? "Sesión no válida." };

  const { data: allFolders, error: listErr } = await supabase
    .from("document_folders")
    .select("*")
    .eq("matter_id", matterId)
    .eq("user_id", user.id);

  if (listErr) {
    if (isMissingSchemaError(listErr)) return { ok: false, error: MISSING_007_MSG };
    return { ok: false, error: formatDbError("Error leyendo carpetas.", listErr) };
  }

  const folders = (allFolders ?? []) as DocumentFolder[];
  const target = folders.find((f) => f.id === folderId);
  if (!target) {
    return { ok: false, error: "Carpeta no encontrada." };
  }

  const parentId = target.parent_id ?? null;
  const parentLabel = parentId
    ? getFolderPathString(parentId, folders) || "General"
    : "General";

  // Subir subcarpetas directas y documentos un nivel
  await Promise.all([
    supabase
      .from("document_folders")
      .update({ parent_id: parentId })
      .eq("parent_id", folderId)
      .eq("user_id", user.id),
    supabase
      .from("documents")
      .update({ folder_id: parentId, folder: parentLabel })
      .eq("folder_id", folderId)
      .eq("user_id", user.id),
  ]);

  const { error } = await supabase
    .from("document_folders")
    .delete()
    .eq("id", folderId)
    .eq("user_id", user.id);

  if (error) {
    return {
      ok: false,
      error: formatDbError("No se pudo quitar la carpeta.", error),
    };
  }

  revalidatePath(`/app/expedientes/${matterId}`);
  revalidatePath("/app/documentos");
  return { ok: true };
}

/** Mueve uno o varios documentos a otra carpeta (o a la raíz del expediente si targetFolderId es null) */
export async function moveDocumentsToFolderAction(
  documentIds: string[],
  matterId: string,
  targetFolderId: string | null
): Promise<CrmActionResult> {
  const cleanIds = Array.from(new Set(documentIds.filter(Boolean)));
  if (cleanIds.length === 0) {
    return { ok: false, error: "Selecciona al menos un documento para mover." };
  }

  const { supabase, user, error: authErr } = await requireVerifiedLawyer();
  if (!user || authErr) return { ok: false, error: authErr ?? "Sesión no válida." };

  let folderLabel = "General";
  if (targetFolderId) {
    const { data: allFolders } = await supabase
      .from("document_folders")
      .select("*")
      .eq("matter_id", matterId)
      .eq("user_id", user.id);

    if (allFolders) {
      folderLabel =
        getFolderPathString(targetFolderId, allFolders as DocumentFolder[]) ||
        "General";
    }
  }

  const { error } = await supabase
    .from("documents")
    .update({
      folder_id: targetFolderId || null,
      folder: folderLabel,
    })
    .in("id", cleanIds)
    .eq("matter_id", matterId)
    .eq("user_id", user.id);

  if (error) {
    if (isMissingSchemaError(error)) return { ok: false, error: MISSING_007_MSG };
    return {
      ok: false,
      error: formatDbError("No se pudieron mover los documentos.", error),
    };
  }

  revalidatePath(`/app/expedientes/${matterId}`);
  revalidatePath("/app/documentos");
  return { ok: true };
}

/**
 * «Aplicar estructura» en un expediente:
 *  - 'numbered': crea las carpetas numeradas estándar que falten.
 *  - 'custom' («Respetar mis carpetas»): quita las carpetas numeradas estándar que estén vacías.
 */
export async function applyMatterFolderStructureAction(
  matterId: string,
  mode: FolderStructureMode
): Promise<CrmActionResult<{ created: number; removed: number }>> {
  const { supabase, user, error: authErr } = await requireVerifiedLawyer();
  if (!user || authErr) return { ok: false, error: authErr ?? "Sesión no válida." };

  const [{ data: existingFolders, error: listErr }, { data: docsInMatter }] =
    await Promise.all([
      supabase
        .from("document_folders")
        .select("*")
        .eq("matter_id", matterId)
        .eq("user_id", user.id),
      supabase
        .from("documents")
        .select("folder_id")
        .eq("matter_id", matterId)
        .eq("user_id", user.id),
    ]);

  if (listErr) {
    if (isMissingSchemaError(listErr)) return { ok: false, error: MISSING_007_MSG };
    return {
      ok: false,
      error: formatDbError("No se pudo aplicar la estructura de carpetas.", listErr),
    };
  }

  const folders = (existingFolders ?? []) as DocumentFolder[];
  let created = 0;
  let removed = 0;

  if (mode === "numbered") {
    const rootNames = new Set(
      folders
        .filter((f) => !f.parent_id)
        .map((f) => normalizeSearchText(f.name))
    );
    const toInsert = NUMBERED_MATTER_FOLDERS.filter(
      (name) => !rootNames.has(normalizeSearchText(name))
    ).map((name, idx) => ({
      user_id: user.id,
      matter_id: matterId,
      parent_id: null,
      name,
      position: idx,
    }));

    if (toInsert.length > 0) {
      const { error } = await supabase
        .from("document_folders")
        .insert(toInsert);
      if (error) {
        return {
          ok: false,
          error: formatDbError("No se pudieron crear las carpetas numeradas.", error),
        };
      }
      created = toInsert.length;
    }
  } else {
    // «Respetar mis carpetas»: eliminar solo carpetas numeradas estándar vacías (sin docs ni subcarpetas)
    const numberedSet = new Set(
      NUMBERED_MATTER_FOLDERS.map((n) => normalizeSearchText(n))
    );
    const usedFolderIds = new Set<string>();
    for (const d of (docsInMatter ?? []) as Array<{ folder_id?: string | null }>) {
      if (d.folder_id) usedFolderIds.add(d.folder_id);
    }
    for (const f of folders) {
      if (f.parent_id) usedFolderIds.add(f.parent_id);
    }

    const emptyNumberedIds = folders
      .filter(
        (f) =>
          !f.parent_id &&
          numberedSet.has(normalizeSearchText(f.name)) &&
          !usedFolderIds.has(f.id)
      )
      .map((f) => f.id);

    if (emptyNumberedIds.length > 0) {
      const { error } = await supabase
        .from("document_folders")
        .delete()
        .in("id", emptyNumberedIds)
        .eq("user_id", user.id);
      if (error) {
        return {
          ok: false,
          error: formatDbError("No se pudieron quitar las carpetas numeradas vacías.", error),
        };
      }
      removed = emptyNumberedIds.length;
    }
  }

  // Guardar preferencia en el perfil del despacho (silencioso si la columna aún no existe)
  await supabase
    .from("profiles")
    .update({ folder_mode: mode })
    .eq("id", user.id);

  revalidatePath(`/app/expedientes/${matterId}`);
  revalidatePath("/app/documentos");
  return { ok: true, data: { created, removed } };
}

export async function updateDocumentPreferencesAction(prefs: {
  folderMode?: FolderStructureMode;
  defaultDocSort?: DocumentSortOption;
}): Promise<CrmActionResult> {
  const { supabase, user, error: authErr } = await requireVerifiedLawyer();
  if (!user || authErr) return { ok: false, error: authErr ?? "Sesión no válida." };

  const patch: Record<string, string> = {};
  if (prefs.folderMode) patch.folder_mode = prefs.folderMode;
  if (prefs.defaultDocSort) patch.default_doc_sort = prefs.defaultDocSort;
  if (Object.keys(patch).length === 0) return { ok: true };

  const { error } = await supabase
    .from("profiles")
    .update(patch)
    .eq("id", user.id);

  if (error && !isMissingSchemaError(error)) {
    return {
      ok: false,
      error: formatDbError("No se pudieron guardar las preferencias.", error),
    };
  }

  revalidatePath("/app/documentos");
  return { ok: true };
}
