import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface CandidaturaPayload {
  nome?: string;
  telefono?: string;
  zona?: string;
  eta?: string;
  patentino?: string;
  esperienza?: string;
  origine?: string;
  modulo?: string;
  pagina?: string;
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_content?: string;
  inviato_il?: string;
  sito_web?: string; // honeypot anti-spam, deve arrivare vuoto
}

const FIELD_LABELS: Record<string, string> = {
  telefono: "Telefono",
  zona: "Zona di lavoro",
  eta: "Età",
  patentino: "Patentino",
  esperienza: "Esperienza come agente",
  origine: "Origine",
  modulo: "Modulo compilato",
  pagina: "Pagina",
  utm_source: "UTM Source",
  utm_medium: "UTM Medium",
  utm_campaign: "UTM Campaign",
  utm_content: "UTM Content",
  inviato_il: "Inviato il",
};

function formatValue(key: string, value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (key === "inviato_il") {
    const d = new Date(String(value));
    if (!isNaN(d.getTime())) return d.toLocaleString("it-IT", { timeZone: "Europe/Rome" });
  }
  return String(value);
}

function buildHtmlBody(data: CandidaturaPayload): string {
  const nome = data.nome?.trim() || "Sconosciuto";

  const rows = Object.entries(FIELD_LABELS)
    .filter(([key]) => data[key as keyof CandidaturaPayload] !== undefined && data[key as keyof CandidaturaPayload] !== "")
    .map(([key, label]) => `
      <tr>
        <td style="padding:8px 12px;font-weight:600;color:#555;background:#f9fafb;border-bottom:1px solid #e5e7eb;width:160px;vertical-align:top">${label}</td>
        <td style="padding:8px 12px;color:#111;border-bottom:1px solid #e5e7eb">${formatValue(key, data[key as keyof CandidaturaPayload])}</td>
      </tr>`
    ).join("");

  return `<!DOCTYPE html>
<html lang="it">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f3f4f6;font-family:Arial,Helvetica,sans-serif">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f6;padding:32px 0">
    <tr><td align="center">
      <table width="600" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,.08)">
        <tr>
          <td style="background:#94b0ab;padding:24px 32px">
            <p style="margin:0;font-size:11px;font-weight:700;letter-spacing:2px;text-transform:uppercase;color:rgba(255,255,255,.75)">IL TUO IMMOBILIARE</p>
            <h1 style="margin:6px 0 0;font-size:22px;color:#ffffff">Nuova candidatura agente</h1>
          </td>
        </tr>
        <tr>
          <td style="padding:24px 32px">
            <p style="margin:0 0 20px;font-size:15px;color:#374151">
              <strong>${nome}</strong> si è candidato dalla landing di recruiting. Ecco i dettagli:
            </p>
            <table width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e5e7eb;border-radius:8px;overflow:hidden;font-size:14px">
              ${rows}
            </table>
          </td>
        </tr>
        <tr>
          <td style="padding:16px 32px;background:#f9fafb;border-top:1px solid #e5e7eb">
            <p style="margin:0;font-size:12px;color:#9ca3af;text-align:center">
              Notifica automatica — ITI Gestionale · iltuoimmobiliare.it
            </p>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

function isValidTelefono(v: string): boolean {
  const digits = v.replace(/\D/g, "");
  return /^[+\d\s().\/-]+$/.test(v.trim()) && digits.length >= 8 && digits.length <= 15;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: CORS_HEADERS });
  }

  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
    });
  }

  let data: CandidaturaPayload;
  try {
    data = await req.json();
  } catch {
    return new Response(JSON.stringify({ error: "Invalid JSON body" }), {
      status: 400,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
    });
  }

  // Honeypot: richiesta forgiata, rispondiamo ok senza inviare nulla
  if (data.sito_web) {
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
    });
  }

  const nome = data.nome?.trim() || "";
  const telefono = data.telefono?.trim() || "";
  if (nome.length < 3 || !isValidTelefono(telefono)) {
    return new Response(JSON.stringify({ error: "Invalid payload" }), {
      status: 400,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
    });
  }

  const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");
  if (!RESEND_API_KEY) {
    console.error("RESEND_API_KEY not set");
    return new Response(JSON.stringify({ error: "Server configuration error" }), {
      status: 500,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
    });
  }

  const subject = `Nuova candidatura agente — ${nome}`;

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: "noreply@iltuoimmobiliare.it",
      to: ["info@iltuoimmobiliare.it"],
      subject,
      html: buildHtmlBody(data),
    }),
  });

  if (!res.ok) {
    const err = await res.text();
    console.error("Resend error:", err);
    return new Response(JSON.stringify({ error: "Failed to send email", detail: err }), {
      status: 500,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
    });
  }

  const result = await res.json();
  return new Response(JSON.stringify({ ok: true, id: result.id }), {
    status: 200,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
});
