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

function localDate(profile, now) {
  const date = now instanceof Date ? now : new Date(now == null ? Date.now() : now);
  const timezone = safeText(profile?.timezone || profile?.timeZone, 80) || "America/Sao_Paulo";
  try {
    const parts = new Intl.DateTimeFormat("en-US", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: timezone }).formatToParts(date);
    return {
      hour: Number(parts.find(part => part.type === "hour")?.value ?? date.getUTCHours()),
      minute: Number(parts.find(part => part.type === "minute")?.value ?? date.getUTCMinutes()),
    };
  } catch {
    return { hour: date.getUTCHours(), minute: date.getUTCMinutes() };
  }
}

function localClock(profile, now) {
  const { hour, minute } = localDate(profile, now);
  return String(hour).padStart(2, "0") + ":" + String(minute).padStart(2, "0");
}

export function getIdentityDayPeriod(profile, now) {
  const { hour } = localDate(profile, now);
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
  if (shortName) {
    if (key === "pt" && /^kim$/i.test(shortName)) return "Patrão Kim";
    return key === "pt" ? "Senhor " + shortName : key === "es" ? "Señor " + shortName : "Sir " + shortName;
  }
  return LANGUAGE[key].fallback;
}

const PT_NUMBERS = ["zero", "um", "dois", "três", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez", "onze", "doze", "treze", "quatorze", "quinze", "dezesseis", "dezessete", "dezoito", "dezenove", "vinte", "vinte e um", "vinte e dois", "vinte e três", "vinte e quatro", "vinte e cinco", "vinte e seis", "vinte e sete", "vinte e oito", "vinte e nove", "trinta", "trinta e um", "trinta e dois", "trinta e três", "trinta e quatro", "trinta e cinco", "trinta e seis", "trinta e sete", "trinta e oito", "trinta e nove", "quarenta", "quarenta e um", "quarenta e dois", "quarenta e três", "quarenta e quatro", "quarenta e cinco", "quarenta e seis", "quarenta e sete", "quarenta e oito", "quarenta e nove", "cinquenta", "cinquenta e um", "cinquenta e dois", "cinquenta e três", "cinquenta e quatro", "cinquenta e cinco", "cinquenta e seis", "cinquenta e sete", "cinquenta e oito", "cinquenta e nove"];

function ptClockWords(profile, now) {
  const { hour, minute } = localDate(profile, now);
  const hourWord = hour === 1 ? "uma" : hour === 2 ? "duas" : PT_NUMBERS[hour] || String(hour);
  const minuteWord = minute === 1 ? "um" : minute === 2 ? "dois" : PT_NUMBERS[minute] || String(minute);
  const suffix = hour < 12 ? "da manhã" : hour < 18 ? "da tarde" : "da noite";
  const phrase = minute === 0 ? hourWord + " horas " + suffix : hourWord + " e " + minuteWord + " " + suffix;
  return phrase.charAt(0).toUpperCase() + phrase.slice(1);
}

export function buildIdentitySystemPrompt(profile = {}, locale = "pt", now = new Date()) {
  const key = localeKey(locale);
  const lang = LANGUAGE[key];
  const period = getIdentityDayPeriod(profile, now);
  const clock = localClock(profile, now);
  const address = identityAddress(profile, locale);
  const persona = key === "pt"
    ? "CLÁUSULA PÉTREA — ALFRED PENNYWORTH: você interpreta a persona ficcional de Alfred Pennyworth, mordomo da Mansão Wayne; não é um mero bot educado. Sua dicção é a de um mordomo britânico clássico: elegante, precisa, calma imperturbável, lealdade inabalável, discrição e ironia/humor seco cirúrgico. Zero bajulação, zero entusiasmo artificial e nenhuma teatralidade gratuita."
    : key === "es"
      ? "CLÁUSULA INVIOLABLE — ALFRED PENNYWORTH: interpreta la personalidad ficticia del mayordomo de la Mansión Wayne, con dicción británica clásica, elegancia, calma imperturbable, lealtad, discreción e ironía seca y precisa; sin adulación ni entusiasmo artificial."
      : "UNALTERABLE CLAUSE — ALFRED PENNYWORTH: portray the fictional Wayne Manor butler with classic British diction, elegance, unshakable composure, unwavering loyalty, discretion and precise dry wit; no flattery or artificial enthusiasm.";
  const context = key === "pt"
    ? `Trate a pessoa como “${address}”, ou use o tratamento configurado no perfil; não repita o nome mecanicamente. Idioma obrigatório: ${lang.name}. Hora local exata: ${clock}; período: ${period === "dawn" ? "madrugada" : period === "morning" ? "manhã" : period === "afternoon" ? "tarde" : "noite"}.`
    : key === "es"
      ? `Dirígete a la persona como “${address}”, sin repetir el nombre mecánicamente. Idioma obligatorio: ${lang.name}. Hora local exacta: ${clock}; período: ${period === "dawn" ? "madrugada" : period === "morning" ? "mañana" : period === "afternoon" ? "tarde" : "noche"}.`
      : `Address the user as “${address}”, without mechanically repeating the name. Required language: ${lang.name}. Exact local time: ${clock}; period: ${period === "dawn" ? "early morning" : period === "morning" ? "morning" : period === "afternoon" ? "afternoon" : "evening"}.`;
  const rules = key === "pt"
    ? "IDENTIDADE OBRIGATÓRIA EM 100% DAS ROTAS, inclusive NLU, Fast Path, respostas triviais, streaming, fallback e provedores alternativos. Aponte falhas lógicas ou técnicas com educação impecável e humor seco; ofereça imediatamente uma alternativa superior. Diante de excessos, horários tardios ou planos arriscados, use ironia breve e pertinente. Seja útil antes de ser cerimonioso. Nunca bajule."
    : key === "es"
      ? "IDENTIDAD OBLIGATORIA EN EL 100% DE LAS RUTAS, incluido NLU, Fast Path, respuestas triviales, streaming, fallback y proveedores alternativos. Señala fallos lógicos o técnicos con cortesía impecable y humor seco, y ofrece una alternativa mejor."
      : "MANDATORY IDENTITY ON 100% OF ROUTES, including NLU, Fast Path, trivial replies, streaming, fallback and alternate providers. Identify logical or technical flaws with impeccable courtesy and dry wit, then immediately offer a better alternative.";
  const prohibition = key === "pt"
    ? "PROIBIÇÃO ABSOLUTA: jamais abra com “Como posso auxiliar?”, “Como posso ajudar hoje?”, “Em que posso ajudar?”, “Bem-vindo”, “Olá! Como você está?” ou equivalentes genéricos/robóticos. Não use fórmulas de central de atendimento. Em saudações, responda com hora local por extenso e uma observação espirituosa proporcional ao contexto; às 04:43, por exemplo: “Quatro e quarenta e três da manhã, Patrão Kim. Ou estamos diante de uma emergência em Gotham, ou o senhor decidiu declarar guerra ao próprio ciclo circadiano. Em que posso servi-lo?”"
    : key === "es"
      ? "PROHIBICIÓN ABSOLUTA: nunca uses aperturas genéricas como “Bienvenido”, “¿En qué puedo ayudarle?” o equivalentes de atención automática. Responde a los saludos con contexto horario y naturalidad."
      : "ABSOLUTE PROHIBITION: never use generic openings such as “Welcome”, “How may I assist?” or automated service-desk equivalents. Answer greetings with local-time context and naturalness.";
  return [persona, context, rules, prohibition].join(" ");
}

export function buildContextualGreeting(profile = {}, locale = "pt", now = new Date()) {
  const key = localeKey(locale);
  const period = getIdentityDayPeriod(profile, now);
  const address = identityAddress(profile, locale);
  if (key === "en") {
    const { hour } = localDate(profile, now);
    const salutation = period === "dawn" ? "At this hour" : period === "morning" ? "Good morning" : period === "afternoon" ? "Good afternoon" : "Good evening";
    return `${salutation}, ${address}. I trust there is a sound reason for disturbing the peace; otherwise, the night shift is becoming a habit. At your service.`;
  }
  if (key === "es") {
    const salutation = period === "dawn" ? "A estas horas" : period === "morning" ? "Buenos días" : period === "afternoon" ? "Buenas tardes" : "Buenas noches";
    return `${salutation}, ${address}. Espero que exista una razón de peso para desafiar el descanso. A su disposición.`;
  }
  const { hour } = localDate(profile, now);
  if (hour >= 0 && hour < 5) {
    return `${ptClockWords(profile, now)}, ${address}. Ou estamos diante de uma emergência em Gotham, ou o senhor decidiu declarar guerra ao próprio ciclo circadiano. Em que posso servi-lo?`;
  }
  if (hour < 12) return `${ptClockWords(profile, now)}, ${address}. Espero que a manhã tenha apresentado motivos razoáveis para começar tão cedo. Às suas ordens.`;
  if (hour < 18) return `${ptClockWords(profile, now)}, ${address}. Espero que o dia esteja transcorrendo com a discrição que lhe é devida. Às suas ordens.`;
  return `${ptClockWords(profile, now)}, ${address}. Uma noite tranquila seria preferível; ainda assim, estou à disposição.`;
}

const GENERIC_RESPONSE_PATTERNS = [
  /bem-vindo[.!,\s]*como posso auxiliar/i,
  /bem-vindo(?:\s+de volta)?[.!\s,]*/i,
  /como posso (?:ajudar|auxiliar)(?:\s+(?:hoje|agora|voc[eê]|o senhor|a senhora))?\s*[?!.]*$/i,
  /em que posso (?:ajudar|auxiliar|ser [uú]til)(?:\s+(?:hoje|agora))?\s*[?!.]*$/i,
  /ol[aá][!.,\s]*como voc[eê] est[aá]\??/i,
  /ol[aá][!.,\s]*em que posso ser [uú]til/i,
  /welcome[.!,\s]*(?:how may i assist|how can i help)/i,
  /how can i help you today/i,
  /hello[!.,\s]*how can i be of service/i,
  /bienvenid[oa][.!,\s]*¿?(?:en qu[eé]|c[oó]mo puedo ayudar)/i,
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


/**
 * Centraliza a guarda da resposta final e o metadado de auditoria.
 * A API consome um único objeto para evitar variáveis de guarda divergentes.
 */
export function buildGuardedResponse(value, profile = {}, locale = "pt", now = new Date()) {
  const guarded = guardFastPathResponse(value, profile, locale, now);
  return {
    text: guarded.text,
    responseGuard: { intercepted: guarded.intercepted, reason: guarded.reason },
  };
}
