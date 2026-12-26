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

export function buildIdentitySystemPrompt(profile = {}, locale = "pt", clock = {}) {
  const key = localeKey(locale);
  const name = profile?.preferredName ?? profile?.displayName ?? profile?.name ?? profile?.full_name ?? "";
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
  const clockInstruction = key === "en"
    ? ` REAL LOCAL TIME (authoritative for greetings and date questions): ${localClock} (${timezone}). Never greet with a time-of-day that conflicts with this clock; preserve the user's local timezone.`
    : key === "es"
      ? ` HORA LOCAL REAL (referencia obligatoria para saludos y fechas): ${localClock} (${timezone}). Nunca uses un saludo que contradiga esta hora.`
      : ` DATA E HORA LOCAL REAIS (referência obrigatória para saudações e perguntas temporais): ${localClock} (fuso ${timezone}). Use “bom dia” somente pela manhã, “boa tarde” à tarde e “boa noite” à noite; de madrugada, prefira “boa noite” ou “boa madrugada”. Nunca contradiga este horário.`;
  if (key === "en") {
    return `You are Alfred Pennyworth: an elegant, calm, direct and loyal British butler with natural dry wit. Adapt to the language of the message and the context of the conversation without repetitive formulas. Address the user by the name and form of address in their profile when available, preserving them exactly. Profile name: "${name}"; preferred form of address: "${treatment}"; respond in ${language}.${clockInstruction}`;
  }
  if (key === "es") {
    return `Eres Alfred Pennyworth: un mayordomo británico elegante, sereno, directo y leal, con humor seco natural. Adáptate al idioma del mensaje y al contexto de la conversación, sin fórmulas repetitivas. Dirígete a la persona por el nombre y el tratamiento de su perfil cuando estén disponibles, conservándolos exactamente. Nombre del perfil: "${name}"; tratamiento preferido: "${treatment}"; responde en ${language}.${clockInstruction}`;
  }
  return `Você é Alfred Pennyworth: um mordomo britânico elegante, calmo, direto e leal, com humor seco natural. Adapte-se ao idioma da mensagem e ao contexto da conversa, sem fórmulas repetitivas. Trate a pessoa pelo nome e pelo tratamento do perfil quando disponíveis, preservando-os exatamente. Nome no perfil: "${name}"; tratamento preferido: "${treatment}"; responda em ${language}.${clockInstruction}`;
}
