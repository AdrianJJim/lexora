"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getUserRole } from "@/lib/supabase/auth-cache";
import {
  changePasswordSchema,
  profileUpdateSchema,
} from "@/lib/validation/auth";
import { sanitizeSafeImageUrl } from "@/lib/security/url-guard";

export interface ActionResult {
  ok: boolean;
  error?: string;
  message?: string;
}

export async function updateProfileAction(input: {
  firstName: string;
  lastName: string;
  firmName: string;
  barNumber?: string;
  barAssociation?: string;
  firmCity?: string;
  autonomousCommunity?: string;
}): Promise<ActionResult> {
  const parsed = profileUpdateSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Revisa los datos del perfil.",
    };
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, error: "Tu sesión ha expirado. Vuelve a iniciar sesión." };
  }

  const fullName = `${parsed.data.firstName} ${parsed.data.lastName}`.trim();
  const role = await getUserRole(supabase, user.id);

  if (role === "client") {
    const { error: clientProfileError } = await supabase
      .from("profiles")
      .update({
        first_name: parsed.data.firstName,
        last_name: parsed.data.lastName,
        full_name: fullName,
      })
      .eq("id", user.id);

    if (clientProfileError) {
      return {
        ok: false,
        error: "No se pudieron guardar tus datos personales.",
      };
    }

    await supabase.auth.updateUser({
      data: {
        first_name: parsed.data.firstName,
        last_name: parsed.data.lastName,
        full_name: fullName,
      },
    });

    revalidatePath("/portal", "layout");
    revalidatePath("/portal/perfil");
    return { ok: true, message: "Tus datos se han actualizado correctamente." };
  }

  let { error: profileError } = await supabase.from("profiles").upsert({
    id: user.id,
    first_name: parsed.data.firstName,
    last_name: parsed.data.lastName,
    full_name: fullName,
    firm_name: parsed.data.firmName,
    bar_number: parsed.data.barNumber,
    bar_association: parsed.data.barAssociation,
    firm_city: parsed.data.firmCity,
    autonomous_community: parsed.data.autonomousCommunity,
  });

  if (
    profileError &&
    (profileError.code === "42703" ||
      profileError.code === "PGRST204" ||
      (profileError.message ?? "").toLowerCase().includes("column"))
  ) {
    const retry009 = await supabase.from("profiles").upsert({
      id: user.id,
      first_name: parsed.data.firstName,
      last_name: parsed.data.lastName,
      full_name: fullName,
      firm_name: parsed.data.firmName,
      bar_number: parsed.data.barNumber,
      bar_association: parsed.data.barAssociation,
      firm_city: parsed.data.firmCity,
    });
    profileError = retry009.error;

    if (
      profileError &&
      (profileError.code === "42703" ||
        profileError.code === "PGRST204" ||
        (profileError.message ?? "").toLowerCase().includes("column"))
    ) {
      const retry = await supabase.from("profiles").upsert({
        id: user.id,
        first_name: parsed.data.firstName,
        last_name: parsed.data.lastName,
        full_name: fullName,
        firm_name: parsed.data.firmName,
        bar_number: parsed.data.barNumber,
      });
      profileError = retry.error;
    }
  }

  if (profileError) {
    return {
      ok: false,
      error:
        "No se pudo guardar el perfil. Comprueba que la migración 002 esté aplicada en Supabase.",
    };
  }

  await supabase.auth.updateUser({
    data: {
      first_name: parsed.data.firstName,
      last_name: parsed.data.lastName,
      full_name: fullName,
      firm_name: parsed.data.firmName,
    },
  });

  revalidatePath("/app", "layout");
  revalidatePath("/app/perfil");
  return { ok: true, message: "Perfil actualizado correctamente." };
}

export async function updateAvatarUrlAction(
  avatarUrl: string
): Promise<ActionResult> {
  const rawAvatar = typeof avatarUrl === "string" ? avatarUrl.trim() : "";
  const safeAvatarUrl = rawAvatar
    ? sanitizeSafeImageUrl(rawAvatar, { allowDataUri: false, maxUrlLength: 2048 })
    : "";

  if (rawAvatar && !safeAvatarUrl) {
    return {
      ok: false,
      error: "La URL de la foto de perfil no es válida o utiliza un protocolo no seguro.",
    };
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, error: "Tu sesión ha expirado. Vuelve a iniciar sesión." };
  }

  const { error } = await supabase
    .from("profiles")
    .update({ avatar_url: safeAvatarUrl })
    .eq("id", user.id);

  if (error) {
    return {
      ok: false,
      error: "No se pudo actualizar la foto de perfil en la base de datos.",
    };
  }

  await supabase.auth.updateUser({
    data: { avatar_url: safeAvatarUrl },
  });

  revalidatePath("/app", "layout");
  revalidatePath("/app/perfil");
  revalidatePath("/portal", "layout");
  revalidatePath("/portal/perfil");
  return {
    ok: true,
    message: safeAvatarUrl
      ? "Foto de perfil actualizada."
      : "Foto de perfil eliminada.",
  };
}

export async function changePasswordAction(input: {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}): Promise<ActionResult> {
  const parsed = changePasswordSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error:
        parsed.error.issues[0]?.message ??
        "Revisa los requisitos de la contraseña.",
    };
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user || !user.email) {
    return { ok: false, error: "Tu sesión ha expirado. Vuelve a iniciar sesión." };
  }

  // Verificar contraseña actual antes de autorizar el cambio
  const { error: verifyError } = await supabase.auth.signInWithPassword({
    email: user.email,
    password: parsed.data.currentPassword,
  });

  if (verifyError) {
    return {
      ok: false,
      error: "La contraseña actual no es correcta.",
    };
  }

  const { error: updateError } = await supabase.auth.updateUser({
    password: parsed.data.newPassword,
  });

  if (updateError) {
    return {
      ok: false,
      error: "No se pudo actualizar la contraseña. Inténtalo de nuevo.",
    };
  }

  return { ok: true, message: "Contraseña actualizada correctamente." };
}
