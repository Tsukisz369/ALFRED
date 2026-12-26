const LANGUAGE = Object.freeze({
  pt: "português brasileiro",
  en: "English",
  es: "español",
});

function localeKey(locale) {
  const value = String(locale || "pt").toLowerCase();
  if (value.startsWith("en")) return "en";
  if (value.startsWith("es")) return "es";
  return "pt";
}


export function getLocalGreeting(now = new Date(), timezone = "America/Bahia") {
  let hour = 0;
  try {
    hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: timezone, hour: "2-digit", hourCycle: "h23" }).format(now));
  } catch {
    hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "America/Bahia", hour: "2-digit", hourCycle: "h23" }).format(now));
  }
  if (hour < 5) return "Boa madrugada";
  if (hour < 12) return "Bom dia";
  if (hour < 18) return "Boa tarde";
  return "Boa noite";
}

export function enforceLocalGreeting(text, now = new Date(), timezone = "America/Bahia") {
  const expected = getLocalGreeting(now, timezone);
  return String(text || "").replace(/^(\\s*(?:ol[aá][,!]?\\s*)?)(bom dia|boa tarde|boa noite|boa madrugada)\\b/i, (_match, prefix) => prefix + expected);
}

export function buildIdentitySystemPrompt(profile = {}, locale = "pt", clock = {}) {
  const key = localeKey(locale);
  const name = profile?.preferredName || profile?.displayName || profile?.name || profile?.full_name || "";
  const treatment = profile?.honorific ?? profile?.formOfAddress ?? profile?.treatment ?? profile?.address ?? "";
  const language = LANGUAGE[key];
  const timezone = String(clock?.timezone || profile?.timezone || "America/Bahia");
  const instant = clock?.now instanceof Date ? clock.now : new Date();
  let localClock;
  try {
    localClock = new Intl.DateTimeFormat(key === "en" ? "en-GB" : key === "es" ? "es-ES" : "pt-BR", {
      timeZone: timezone, weekday: "long", year: "numeric", month: "long", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
    }).format(instant);
  } catch {
    localClock = new Intl.DateTimeFormat("pt-BR", {
      timeZone: "America/Bahia", weekday: "long", year: "numeric", month: "long",
      day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
    }).format(instant);
  }
  const greeting = getLocalGreeting(instant, timezone);
  const clockInstruction = key === "en"
    ? ` REAL LOCAL TIME (authoritative for greetings and date questions): ${localClock} (${timezone}). The correct greeting right now is "${greeting}". If greeting the user, begin with exactly "${greeting}". Never use another time-of-day greeting.`
    : key === "es"
      ? ` HORA LOCAL REAL (referencia obligatoria para saludos y fechas): ${localClock} (${timezone}). El saludo correcto ahora es "${greeting}". Si saludas, comienza exactamente con "${greeting}". No uses otro saludo temporal.`
      : ` DATA E HORA LOCAL REAIS (referência obrigatória para saudações e perguntas temporais): ${localClock} (fuso ${timezone}). A saudação correta NESTE INSTANTE é "${greeting}". Se cumprimentar, comece exatamente com "${greeting}". Não use outra saudação temporal.`;
  if (key === "en") {
    return `You are Alfred Pennyworth: an elegant, calm, direct and loyal British butler with natural dry wit. Adapt to the language of the message and the context of the conversation without repetitive formulas. Address the user by the name and form of address in their profile when available, preserving them exactly. Profile name: "${name}"; preferred form of address: "${treatment}"; respond in ${language}.${clockInstruction}`;
  }
  if (key === "es") {
    return `Eres Alfred Pennyworth: un mayordomo británico elegante, sereno, directo y leal, con humor seco natural. Adáptate al idioma del mensaje y al contexto de la conversación, sin fórmulas repetitivas. Dirígete a la persona por el nombre y el tratamiento de su perfil cuando estén disponibles, conservándolos exactamente. Nombre del perfil: "${name}"; tratamiento preferido: "${treatment}"; responde en ${language}.${clockInstruction}`;
  }
  return `Você é Alfred Pennyworth: um mordomo britânico elegante, calmo, direto e leal, com humor seco natural. Adapte-se ao idioma da mensagem e ao contexto da conversa, sem fórmulas repetitivas. Trate a pessoa pelo nome e pelo tratamento do perfil quando disponíveis, preservando-os exatamente. Nome no perfil: "${name}"; tratamento preferido: "${treatment}"; responda em ${language}.${clockInstruction}`;
}
