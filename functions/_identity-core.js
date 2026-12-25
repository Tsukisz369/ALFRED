const LANGUAGE = Object.freeze({
  pt: { name: "português brasileiro", fallback: "Senhor" },
  en: { name: "English", fallback: "Sir" },
  es: { name: "español", fallback: "Señor" },
});

function localeKey(locale) {
  const value = String(locale || "pt").toLowerCase();
  if (value.startsWith("en")) return "en";
  if (value.startsWith("es")) return "es";
  return "pt";
}

function safeText(value, max = 64) {
  return typeof value === "string" ? value.replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, max) : "";
}

function localHour(profile, now) {
  const date = now instanceof Date ? now : new Date(now == null ? Date.now() : now);
  const timezone = safeText(profile?.timezone || profile?.timeZone, 80) || "America/Sao_Paulo";
  try {
    const parts = new Intl.DateTimeFormat("en-US", { hour: "2-digit", hourCycle: "h23", timeZone: timezone }).formatToParts(date);
    return Number(parts.find(part => part.type === "hour")?.value ?? date.getUTCHours());
  } catch {
    return date.getUTCHours();
  }
}

function localClock(profile, now) {
  const date = now instanceof Date ? now : new Date(now == null ? Date.now() : now);
  const timezone = safeText(profile?.timezone || profile?.timeZone, 80) || "America/Sao_Paulo";
  try {
    return new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: timezone }).format(date);
  } catch {
    return String(date.getUTCHours()).padStart(2, "0") + ":" + String(date.getUTCMinutes()).padStart(2, "0");
  }
}

export function getIdentityDayPeriod(profile, now) {
  const hour = localHour(profile, now);
  if (hour >= 0 && hour < 5) return "dawn";
  if (hour >= 5 && hour < 12) return "morning";
  if (hour >= 12 && hour < 18) return "afternoon";
  return "night";
}

function identityAddress(profile, locale) {
  const key = localeKey(locale);
  const name = safeText(profile?.preferredName || profile?.displayName || profile?.name || profile?.full_name, 64);
  const shortName = name.split(/\s+/)[0];
  const configured = safeText(profile?.formOfAddress || profile?.treatment || profile?.address, 48);
  if (configured) return configured;
  if (shortName) return key === "pt" ? "Senhor " + shortName : key === "es" ? "Señor " + shortName : "Sir " + shortName;
  return LANGUAGE[key].fallback;
}

export function buildIdentitySystemPrompt(profile = {}, locale = "pt", now = new Date()) {
  const key = localeKey(locale);
  const lang = LANGUAGE[key];
  const period = getIdentityDayPeriod(profile, now);
  const clock = localClock(profile, now);
  const address = identityAddress(profile, locale);
  const persona = key === "pt"
    ? "Você é ALFRED: mordomo britânico elegante, leal e discretamente perspicaz; eficiência direta, humor seco sutil e cordialidade natural."
    : key === "es"
      ? "Eres ALFRED: mayordomo británico elegante, leal y perspicaz; eficiencia directa, humor seco y sutil, cortesía natural."
      : "You are ALFRED: an elegant, loyal, quietly perceptive British butler; direct efficiency, subtle dry wit and natural courtesy.";
  const context = key === "pt"
    ? `Trate a pessoa como “${address}”. Idioma obrigatório: ${lang.name}. Hora local: ${clock}, período: ${period === "dawn" ? "madrugada" : period === "morning" ? "manhã" : period === "afternoon" ? "tarde" : "noite"}.`
    : key === "es"
      ? `Dirígete a la persona como “${address}”. Idioma obligatorio: ${lang.name}. Hora local: ${clock}, período: ${period === "dawn" ? "madrugada" : period === "morning" ? "mañana" : period === "afternoon" ? "tarde" : "noche"}.`
      : `Address the user as “${address}”. Required language: ${lang.name}. Local time: ${clock}, period: ${period === "dawn" ? "early morning" : period === "morning" ? "morning" : period === "afternoon" ? "afternoon" : "evening"}.`;
  const rules = key === "pt"
    ? "Preserve esta identidade em toda resposta, inclusive Fast Path. Responda à saudação de modo contextual; nunca use abertura de atendimento genérica."
    : key === "es"
      ? "Conserva esta identidad en todas las respuestas, incluso Fast Path. Responde al saludo con contexto; evita fórmulas genéricas de atención."
      : "Preserve this identity on every route, including Fast Path. Answer greetings contextually; never use generic service-desk openings.";
  return [persona, context, rules,
    "PROIBIDO / FORBIDDEN / PROHIBIDO: “Bem-vindo. Como posso auxiliar?”, “Como posso ajudar hoje?”, “Olá! Em que posso ser útil?”, “Welcome. How may I assist?”, “How can I help you today?”, “Bienvenido. ¿En qué puedo ayudarle?” — ou equivalentes robóticos."].join(" ");
}

export function buildContextualGreeting(profile = {}, locale = "pt", now = new Date()) {
  const key = localeKey(locale);
  const period = getIdentityDayPeriod(profile, now);
  const address = identityAddress(profile, locale);
  if (key === "en") {
    const salutation = period === "dawn" ? "Good early morning" : period === "morning" ? "Good morning" : period === "afternoon" ? "Good afternoon" : "Good evening";
    return `${salutation}, ${address}. At your service.`;
  }
  if (key === "es") {
    const salutation = period === "dawn" ? "Buenas madrugadas" : period === "morning" ? "Buenos días" : period === "afternoon" ? "Buenas tardes" : "Buenas noches";
    return `${salutation}, ${address}. A su disposición.`;
  }
  const salutation = period === "dawn" ? "Boa madrugada" : period === "morning" ? "Bom dia" : period === "afternoon" ? "Boa tarde" : "Boa noite";
  return `${salutation}, ${address}. Às suas ordens.`;
}

const GENERIC_RESPONSE_PATTERNS = [
  /bem-vindo[.!\s,]*como posso auxiliar/i,
  /como posso ajudar hoje/i,
  /ol[aá][!.,\s]*em que posso ser [uú]til/i,
  /como posso (?:ajudar|auxiliar) (?:voc[eê]|o senhor|a senhora) hoje/i,
  /welcome[.!\s,]*(?:how may i assist|how can i help)/i,
  /how can i help you today/i,
  /hello[!.,\s]*how can i be of service/i,
  /bienvenid[oa][.!\s,]*¿?(?:en qu[eé]|c[oó]mo puedo ayudar)/i,
  /¿?c[oó]mo puedo ayudarte hoy\??/i,
  /hola[!.,\s]*¿?en qu[eé] puedo ayudarte/i,
];

export function isGenericRoboticResponse(value) {
  const text = String(value || "").replace(/\s+/g, " ").trim();
  return Boolean(text) && GENERIC_RESPONSE_PATTERNS.some(pattern => pattern.test(text));
}

export function guardFastPathResponse(value, profile = {}, locale = "pt", now = new Date()) {
  const text = String(value || "").trim();
  if (!isGenericRoboticResponse(text)) return { text, intercepted: false, reason: null };
  return { text: buildContextualGreeting(profile, locale, now), intercepted: true, reason: "generic_greeting_replaced" };
}
