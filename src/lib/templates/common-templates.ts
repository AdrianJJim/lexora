import type {
  DocumentTemplate,
  Jurisdiction,
  TemplateType,
} from "@/types/database";
import { extractTemplateVariables } from "@/lib/templates/variables";

export interface CommonTemplateDefinition {
  /** ID estable con prefijo "common:" para distinguirlo de los UUID propios */
  id: string;
  key: string;
  name: string;
  template_type: TemplateType;
  jurisdiction: Jurisdiction | "";
  description: string;
  content: string;
  variables: string[];
}

interface RawCommonTemplate {
  key: string;
  name: string;
  template_type: TemplateType;
  jurisdiction: Jurisdiction | "";
  description: string;
  content: string;
}

const RAW_COMMON_TEMPLATES: RawCommonTemplate[] = [
  {
    key: "personacion",
    name: "Escrito de personación",
    template_type: "escrito_tramite",
    jurisdiction: "civil",
    description:
      "Comparecencia formal con procurador y dirección letrada solicitando que se tenga por personada y parte a nuestra representación.",
    content: `AL {{expediente.organo_judicial}}

Procedimiento: {{expediente.tipo_procedimiento}}
Autos n.º: {{expediente.numero_autos}}
NIG: {{expediente.nig}}
Referencia despacho: {{expediente.numero}}

D./D.ª {{expediente.procurador}}, Procurador/a de los Tribunales, en nombre y representación de {{cliente.nombre_completo}}, con NIF/CIF {{cliente.nif}} y domicilio en {{cliente.direccion}}, representación que se acredita mediante apoderamiento apud acta / poder general para pleitos, bajo la dirección letrada de D./D.ª {{abogado.nombre}}, colegiado/a n.º {{abogado.numero_colegiado}} del {{abogado.colegio}}, en los autos arriba referenciados seguidos frente a {{expediente.parte_contraria}}, ante el Juzgado comparezco y, como mejor proceda en Derecho, DIGO:

PRIMERO.— Que por medio del presente escrito esta representación procesal se persona formalmente en las presentes actuaciones en defensa de los intereses de {{cliente.nombre_completo}}.

SEGUNDO.— Que interesa al derecho de esta parte que se entiendan con esta representación las sucesivas diligencias, traslados y notificaciones del procedimiento, facilitándose copia íntegra de lo actuado hasta la fecha.

{{extra}}

Por lo expuesto,
SUPLICO AL JUZGADO que, teniendo por presentado este escrito con el apoderamiento que se acompaña, se sirva admitirlo, tenga por personada y parte a esta representación en nombre de {{cliente.nombre_completo}} y acuerde dar traslado de las actuaciones practicadas.

Es Justicia que pido en {{despacho.ciudad}}, a {{fecha.hoy_en_letra}}.

Fdo.: Letrado/a D./D.ª {{abogado.nombre}} (Col. {{abogado.numero_colegiado}} · {{abogado.colegio}})
Fdo.: Procurador/a D./D.ª {{expediente.procurador}}`,
  },
  {
    key: "aportar_documentos",
    name: "Escrito aportando documentos",
    template_type: "escrito_tramite",
    jurisdiction: "civil",
    description:
      "Aportación de nueva documentación relevante o requerida por el Juzgado con traslado a las demás partes.",
    content: `AL {{expediente.organo_judicial}}

Procedimiento: {{expediente.tipo_procedimiento}}
Autos n.º: {{expediente.numero_autos}}
NIG: {{expediente.nig}}
Referencia despacho: {{expediente.numero}}

D./D.ª {{expediente.procurador}}, Procurador/a de los Tribunales, en nombre y representación de {{cliente.nombre_completo}} (NIF/CIF {{cliente.nif}}), bajo la dirección técnica de D./D.ª {{abogado.nombre}}, colegiado/a n.º {{abogado.numero_colegiado}} del {{abogado.colegio}}, en los autos referenciados seguidos frente a {{expediente.parte_contraria}}, ante el Juzgado comparezco y DIGO:

PRIMERO.— Que dentro del trámite procesal oportuno y al amparo del artículo 270 de la Ley de Enjuiciamiento Civil, esta representación aporta la siguiente documentación de interés directo para el esclarecimiento de los hechos controvertidos:

{{extra}}

SEGUNDO.— Que dichos documentos resultan pertinentes, útiles y necesarios para la resolución del procedimiento, solicitando su unión a los autos y traslado a la parte contraria.

Por lo expuesto,
SUPLICO AL JUZGADO que tenga por presentado este escrito junto con la documentación adjunta, se sirva admitirlos y acuerde su incorporación a los autos de su razón a los efectos legales oportunos.

Es Justicia que pido en {{despacho.ciudad}}, a {{fecha.hoy_en_letra}}.

Fdo.: Letrado/a D./D.ª {{abogado.nombre}} (Col. {{abogado.numero_colegiado}})
Fdo.: Procurador/a D./D.ª {{expediente.procurador}}`,
  },
  {
    key: "impulso_procedimiento",
    name: "Impulso del procedimiento",
    template_type: "escrito_tramite",
    jurisdiction: "",
    description:
      "Escrito solicitando el impulso de oficio de actuaciones paralizadas y el dictado de la resolución pendiente.",
    content: `AL {{expediente.organo_judicial}}

Procedimiento: {{expediente.tipo_procedimiento}}
Autos n.º: {{expediente.numero_autos}}
NIG: {{expediente.nig}}
Referencia despacho: {{expediente.numero}}

D./D.ª {{expediente.procurador}}, Procurador/a de los Tribunales, en nombre y representación de {{cliente.nombre_completo}} (NIF/CIF {{cliente.nif}}), bajo la dirección letrada de D./D.ª {{abogado.nombre}}, colegiado/a n.º {{abogado.numero_colegiado}} del {{abogado.colegio}}, en los autos arriba indicados seguidos frente a {{expediente.parte_contraria}}, ante el Juzgado comparezco y DIGO:

PRIMERO.— Que habiendo transcurrido sobradamente el trámite procesal correspondiente sin que conste resolución posterior, interesa al derecho de mi representado que se impulse de oficio el curso de las actuaciones conforme al artículo 179 de la Ley de Enjuiciamiento Civil y al derecho a un proceso sin dilaciones indebidas.

{{extra}}

Por lo expuesto,
SUPLICO AL JUZGADO que tenga por presentado este escrito y acuerde dar el debido impulso procesal al procedimiento, dictando la resolución que en Derecho proceda conforme al estado actual de los autos.

Es Justicia que pido en {{despacho.ciudad}}, a {{fecha.hoy_en_letra}}.

Fdo.: Letrado/a D./D.ª {{abogado.nombre}} (Col. {{abogado.numero_colegiado}})
Fdo.: Procurador/a D./D.ª {{expediente.procurador}}`,
  },
  {
    key: "requerimiento_pago",
    name: "Requerimiento extrajudicial de pago",
    template_type: "carta_burofax",
    jurisdiction: "extrajudicial",
    description:
      "Requerimiento fehaciente previo a acciones judiciales (apto para burofax o carta certificada) con plazo de cumplimiento.",
    content: `REQUERIMIENTO EXTRAJUDICIAL DE PAGO
(Envío fehaciente con certificación de contenido y acuse de recibo)

En {{despacho.ciudad}}, a {{fecha.hoy_en_letra}}.

A la atención de: {{expediente.parte_contraria}}
Referencia de expediente: {{expediente.numero}}

Muy Sr./Sra. nuestro/a:

Me dirijo a usted en mi condición de Letrado/a de {{despacho.nombre}}, colegiado/a n.º {{abogado.numero_colegiado}} del {{abogado.colegio}}, actuando en nombre y representación de mi cliente {{cliente.nombre_completo}}, con NIF/CIF {{cliente.nif}} y domicilio en {{cliente.direccion}}.

PRIMERO.— Mi representado mantiene frente a usted un crédito vencido, líquido y exigible derivado de la relación jurídica mantenida entre ambas partes, cuyo pago permanece impagado a fecha de hoy pese a las gestiones amistosas realizadas.

{{extra}}

SEGUNDO.— Por medio de la presente le requerimos formalmente para que, en el plazo improrrogable de SIETE (7) DÍAS NATURALES contados desde la recepción de esta comunicación, proceda al abono íntegro de las cantidades adeudadas o contacte con este despacho para formalizar un acuerdo de pago fehaciente.

TERCERO.— Le advertimos expresamente que, transcurrido dicho plazo sin atender este requerimiento, mi cliente se verá obligado a ejercitar sin más aviso las acciones judiciales oportunas ante los Tribunales competentes, reclamando principal, intereses de demora y costas procesales. Asimismo, el presente requerimiento interrumpe la prescripción a los efectos del artículo 1973 del Código Civil.

Sin otro particular, quedo a su disposición para alcanzar una solución amistosa dentro del plazo indicado.

Atentamente,

Fdo.: D./D.ª {{abogado.nombre}}
Letrado/a Col. n.º {{abogado.numero_colegiado}} ({{abogado.colegio}})
{{despacho.nombre}}`,
  },
  {
    key: "copia_grabacion_vista",
    name: "Solicitud de copia de la grabación de la vista",
    template_type: "escrito_tramite",
    jurisdiction: "",
    description:
      "Petición de entrega de copia del soporte audiovisual de la vista o audiencia previa (art. 147 LEC).",
    content: `AL {{expediente.organo_judicial}}

Procedimiento: {{expediente.tipo_procedimiento}}
Autos n.º: {{expediente.numero_autos}}
NIG: {{expediente.nig}}
Referencia despacho: {{expediente.numero}}

D./D.ª {{expediente.procurador}}, Procurador/a de los Tribunales, en nombre y representación de {{cliente.nombre_completo}} (NIF/CIF {{cliente.nif}}), bajo la dirección letrada de D./D.ª {{abogado.nombre}}, colegiado/a n.º {{abogado.numero_colegiado}} del {{abogado.colegio}}, en los autos arriba referenciados frente a {{expediente.parte_contraria}}, ante el Juzgado comparezco y DIGO:

PRIMERO.— Que habiéndose celebrado vista / comparecencia en las presentes actuaciones, interesa al derecho de defensa de esta parte disponer de copia íntegra de la grabación audiovisual del acto, al amparo de lo dispuesto en el artículo 147 de la Ley de Enjuiciamiento Civil.

{{extra}}

Por lo expuesto,
SUPLICO AL JUZGADO que tenga por presentado este escrito y acuerde expedir y poner a disposición de esta representación copia de la grabación audiovisual de la vista celebrada en los presentes autos (mediante descarga telemática o soporte facilitado al efecto).

Es Justicia que pido en {{despacho.ciudad}}, a {{fecha.hoy_en_letra}}.

Fdo.: Letrado/a D./D.ª {{abogado.nombre}} (Col. {{abogado.numero_colegiado}})
Fdo.: Procurador/a D./D.ª {{expediente.procurador}}`,
  },
  {
    key: "suspension_vista",
    name: "Solicitud de suspensión de señalamiento",
    template_type: "escrito_tramite",
    jurisdiction: "civil",
    description:
      "Interesa la suspensión y nuevo señalamiento de vista por coincidencia o causa legal justificada (art. 188 LEC).",
    content: `AL {{expediente.organo_judicial}}

Procedimiento: {{expediente.tipo_procedimiento}}
Autos n.º: {{expediente.numero_autos}}
NIG: {{expediente.nig}}
Referencia despacho: {{expediente.numero}}

D./D.ª {{expediente.procurador}}, Procurador/a de los Tribunales, en nombre y representación de {{cliente.nombre_completo}} (NIF/CIF {{cliente.nif}}), bajo la dirección letrada de D./D.ª {{abogado.nombre}}, colegiado/a n.º {{abogado.numero_colegiado}} del {{abogado.colegio}}, en los autos arriba indicados seguidos frente a {{expediente.parte_contraria}}, ante el Juzgado comparezco y DIGO:

PRIMERO.— Que al amparo del artículo 188 de la Ley de Enjuiciamiento Civil, esta dirección letrada interesa la suspensión del acto señalado por concurrir causa legal justificada debidamente acreditada, sin ánimo dilatorio alguno y dentro del plazo procesal establecido.

{{extra}}

Por lo expuesto,
SUPLICO AL JUZGADO que tenga por presentado este escrito con el justificante que se acompaña, se sirva admitirlo y acuerde la suspensión del señalamiento fijado, señalando nueva fecha para su celebración.

Es Justicia que pido en {{despacho.ciudad}}, a {{fecha.hoy_en_letra}}.

Fdo.: Letrado/a D./D.ª {{abogado.nombre}} (Col. {{abogado.numero_colegiado}})
Fdo.: Procurador/a D./D.ª {{expediente.procurador}}`,
  },
  {
    key: "tasacion_costas",
    name: "Solicitud de tasación de costas",
    template_type: "escrito_tramite",
    jurisdiction: "civil",
    description:
      "Escrito tras resolución firme con condena en costas interesando su práctica por el LAJ (art. 242 LEC).",
    content: `AL {{expediente.organo_judicial}}

Procedimiento: {{expediente.tipo_procedimiento}}
Autos n.º: {{expediente.numero_autos}}
NIG: {{expediente.nig}}
Referencia despacho: {{expediente.numero}}

D./D.ª {{expediente.procurador}}, Procurador/a de los Tribunales, en nombre y representación de {{cliente.nombre_completo}} (NIF/CIF {{cliente.nif}}), bajo la dirección letrada de D./D.ª {{abogado.nombre}}, colegiado/a n.º {{abogado.numero_colegiado}} del {{abogado.colegio}}, en los autos referenciados frente a {{expediente.parte_contraria}}, ante el Juzgado comparezco y DIGO:

PRIMERO.— Que habiendo adquirido firmeza la resolución recaída en las presentes actuaciones con expresa imposición de las costas procesales a {{expediente.parte_contraria}}, interesa al derecho de mi mandante solicitar la práctica de la tasación de costas conforme al artículo 242 de la Ley de Enjuiciamiento Civil.

SEGUNDO.— Que a tal fin se acompañan minuta detallada de honorarios de Letrado y cuenta de derechos y suplidos de Procurador junto con sus justificantes acreditativos.

{{extra}}

Por lo expuesto,
SUPLICO AL JUZGADO que tenga por presentado este escrito con las minutas y justificantes adjuntos y acuerde que por el/la Letrado/a de la Administración de Justicia se practique la oportuna tasación de costas, dando traslado de la misma a las partes por el plazo legal.

Es Justicia que pido en {{despacho.ciudad}}, a {{fecha.hoy_en_letra}}.

Fdo.: Letrado/a D./D.ª {{abogado.nombre}} (Col. {{abogado.numero_colegiado}})
Fdo.: Procurador/a D./D.ª {{expediente.procurador}}`,
  },
  {
    key: "hoja_encargo",
    name: "Hoja de encargo profesional",
    template_type: "hoja_encargo",
    jurisdiction: "",
    description:
      "Modelo de contrato de prestación de servicios jurídicos con objeto, honorarios y cláusula RGPD.",
    content: `HOJA DE ENCARGO PROFESIONAL — EXPEDIENTE {{expediente.numero}}

En {{despacho.ciudad}}, a {{fecha.hoy_en_letra}}.

REUNIDOS

De una parte, EL DESPACHO PROFESIONAL:
{{despacho.nombre}}, representado por el/la Letrado/a D./D.ª {{abogado.nombre}}, colegiado/a n.º {{abogado.numero_colegiado}} del {{abogado.colegio}}.

Y de otra parte, EL CLIENTE:
{{cliente.nombre_completo}}, con NIF/NIE/CIF {{cliente.nif}} y domicilio en {{cliente.direccion}}.

EXPONEN Y PACTAN

1. OBJETO DEL ENCARGO
El Cliente encomienda al Despacho la dirección jurídica y defensa de sus intereses en el expediente {{expediente.numero}} ({{expediente.tipo_procedimiento}}, frente a {{expediente.parte_contraria}}, ante {{expediente.organo_judicial}}, autos {{expediente.numero_autos}}).

2. HONORARIOS Y CONDICIONES PARTICULARES
{{extra}}

No quedan incluidos en los honorarios los aranceles de Procurador ({{expediente.procurador}}), tasas judiciales, peritajes, notarías ni eventuales recursos ante instancias superiores salvo pacto expreso por escrito.

3. PROTECCIÓN DE DATOS Y SECRETO PROFESIONAL
Los datos personales facilitados serán tratados por {{despacho.nombre}} exclusivamente para la ejecución del presente encargo profesional, bajo estricto deber de secreto profesional conforme al Estatuto General de la Abogacía Española y al Reglamento (UE) 2016/679 (RGPD).

Y en prueba de conformidad, ambas partes firman la presente Hoja de Encargo por duplicado en el lugar y fecha indicados.

Por {{despacho.nombre}}                     El Cliente
Fdo.: D./D.ª {{abogado.nombre}}             Fdo.: {{cliente.nombre_completo}}`,
  },
];

export const COMMON_TEMPLATES: CommonTemplateDefinition[] =
  RAW_COMMON_TEMPLATES.map((tpl) => ({
    ...tpl,
    id: `common:${tpl.key}`,
    variables: extractTemplateVariables(tpl.content),
  }));

export function getCommonTemplateById(
  id: string
): CommonTemplateDefinition | null {
  return (
    COMMON_TEMPLATES.find((t) => t.id === id || t.key === id) ?? null
  );
}

export interface SelectableTemplateOption {
  id: string;
  name: string;
  template_type: TemplateType;
  jurisdiction: Jurisdiction | "";
  description: string;
  source_kind: "text" | "docx";
  origin: "firm_text" | "firm_docx" | "common";
  originLabel: string;
  base_common_key: string;
  content: string;
  variables: string[];
  original_filename?: string;
}

/**
 * Combina las plantillas activas del despacho (primero) con las comunes de Lexora.
 * Si el despacho duplicó una común ("Duplicar como propia"), su versión sustituye
 * a la común en los selectores del expediente.
 */
export function buildSelectableTemplates(
  firmTemplates: DocumentTemplate[]
): SelectableTemplateOption[] {
  const activeFirm = firmTemplates.filter((t) => !t.archived_at);
  const overriddenCommonKeys = new Set(
    activeFirm.map((t) => t.base_common_key).filter(Boolean)
  );

  const firmOptions: SelectableTemplateOption[] = activeFirm.map((t) => ({
    id: t.id,
    name: t.name,
    template_type: t.template_type,
    jurisdiction: t.jurisdiction,
    description: t.description,
    source_kind: t.source_kind,
    origin: t.source_kind === "docx" ? "firm_docx" : "firm_text",
    originLabel:
      t.source_kind === "docx" ? "Word del despacho" : "del despacho",
    base_common_key: t.base_common_key,
    content: t.content,
    variables: t.variables,
    original_filename: t.original_filename,
  }));

  const commonOptions: SelectableTemplateOption[] = COMMON_TEMPLATES.filter(
    (c) => !overriddenCommonKeys.has(c.key)
  ).map((c) => ({
    id: c.id,
    name: c.name,
    template_type: c.template_type,
    jurisdiction: c.jurisdiction,
    description: c.description,
    source_kind: "text",
    origin: "common",
    originLabel: "Común de Lexora",
    base_common_key: c.key,
    content: c.content,
    variables: c.variables,
  }));

  return [...firmOptions, ...commonOptions];
}
