import { describe, expect, it } from "vitest";
import {
  buildClientsExcelCsv,
  buildClientVCard,
  mapCsvToClients,
  mapCsvToContacts,
} from "@/lib/crm/csv";
import type { Client, ClientCustomFieldDefinition } from "@/types/database";

const SAMPLE_CLIENT: Client = {
  id: "cli-1",
  user_id: "usr-1",
  full_name: "Alba Serrano Domínguez",
  client_type: "individual",
  tax_id: "28945112A",
  email: "alba.demo@example.com",
  phone: "612 340 891",
  address: "C/ Asunción 42",
  city: "Sevilla",
  status: "active",
  rgpd_consent: true,
  referral_source: "Recomendación",
  tags: ["VIP", "Portal"],
  custom_fields: { modalidad_encargo: "Hoja cerrada", cobertura: true },
  notes: "Observación; con punto y coma",
  created_at: "2026-05-10T10:00:00.000Z",
  updated_at: "2026-05-10T10:00:00.000Z",
};

const CUSTOM_DEFS: ClientCustomFieldDefinition[] = [
  {
    id: "cf-1",
    user_id: "usr-1",
    field_key: "modalidad_encargo",
    label: "Modalidad de encargo",
    field_type: "select",
    options: ["Hoja cerrada", "Iguala"],
    position: 1,
    created_at: "2026-05-01T00:00:00.000Z",
  },
  {
    id: "cf-2",
    user_id: "usr-1",
    field_key: "cobertura",
    label: "Defensa jurídica",
    field_type: "boolean",
    options: [],
    position: 2,
    created_at: "2026-05-01T00:00:00.000Z",
  },
];

describe("exportación Excel CSV, importación CSV/Google Contacts y vCard", () => {
  it("genera CSV con BOM UTF-8 y columnas para cada campo propio del despacho", () => {
    const csv = buildClientsExcelCsv([SAMPLE_CLIENT], CUSTOM_DEFS);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain("Modalidad de encargo;Defensa jurídica");
    expect(csv).toContain("Hoja cerrada;Sí");
    expect(csv).toContain('"Observación; con punto y coma"');
  });

  it("importa tanto CSV de Excel (';') como formato Google Contacts (',')", () => {
    const excelCsv = [
      "Nombre o razón social;NIF / NIE / CIF;Correo electrónico;Teléfono;Estado;Etiquetas",
      "Alejandro Morales Vega;45821309L;alejandro@example.com;617 482 109;Potencial;VIP",
    ].join("\n");

    const parsedExcel = mapCsvToClients(excelCsv);
    expect(parsedExcel).toHaveLength(1);
    expect(parsedExcel[0]?.validTaxId).toBe(true);
    expect(parsedExcel[0]?.status).toBe("potential");
    expect(parsedExcel[0]?.tags).toEqual(["VIP"]);

    const googleCsv = [
      "Given Name,Family Name,E-mail 1 - Value,Phone 1 - Value,Organization 1 - Name",
      "Carmen,Ortiz Luna,cortiz@example.com,610 228 941,Procuraduría Ortiz",
    ].join("\n");

    const parsedContacts = mapCsvToContacts(googleCsv);
    expect(parsedContacts).toHaveLength(1);
    expect(parsedContacts[0]?.fullName).toBe("Carmen Ortiz Luna");
    expect(parsedContacts[0]?.organization).toBe("Procuraduría Ortiz");
  });

  it("genera tarjeta vCard (.vcf) válida con nombre, teléfono y NIF", () => {
    const vcf = buildClientVCard(SAMPLE_CLIENT);
    expect(vcf).toContain("BEGIN:VCARD");
    expect(vcf).toContain("FN:Alba Serrano Domínguez");
    expect(vcf).toContain("TEL;TYPE=CELL,VOICE:612 340 891");
    expect(vcf).toContain("28945112A");
    expect(vcf).toContain("END:VCARD");
  });
});
