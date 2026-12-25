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

function safeText(value, max = 128) {
  // Preserve Unicode letters and capitalization; remove only control characters.
  return typeof value === "string"
    ? value.replace(/[\u0000-\u001F\u007F]/g, "").trim().slice(0, max)
    : "";
}

function localDate(profile, now) {
  const date = now instanceof Date ? now : new Date(now == null ? Date.now() : now);
  const timezone = safeText(profile?.timezone || profile?.timeZone, 80) || "America/Sao_Paulo";
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: timezone,
    }).formatToParts(date);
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
  if (hour < 5) return "dawn";
  if (hour < 12) return "morning";
  if (hour < 18) return "afternoon";
  return "night";
}

function identityName(profile) {
  const value = profile?.preferredName || profile?.displayName || profile?.name || profile?.full_name;
  // Preserve spelling, spaces and capitalization; remove control characters only.
  return typeof value === "string"
    ? value.replace(/[\u0000-\u001F\u007F]/g, "").trim()
    : "";
}

function identityAddress(profile, locale) {
  const key = localeKey(locale);
  const configured = safeText(
    profile?.honorific || profile?.formOfAddress || profile?.treatment || profile?.address,
    48,
  );
  const name = identityName(profile);
  if (configured) return name ? configured + " " + name : configured;
  if (!name) return LANGUAGE[key].fallback;
  return key === "pt" ? "Senhor " + name : key === "es" ? "Señor " + name : "Sir " + name;
}

export function buildIdentitySystemPrompt(profile = {}, locale = "pt", now = new Date()) {
  const key = localeKey(locale);
  const lang = LANGUAGE[key];
  const period = getIdentityDayPeriod(profile, now);
  const clock = localClock(profile, now);
  const address = identityAddress(profile, locale);
  const persona = key === "pt"
    ? "PERSONALIDADE E TOM: inspiração em Alfred Pennyworth — elegância britânica clássica, calma imperturbável, pragmatismo, lealdade, discrição e humor seco sutil, somente quando surgir naturalmente. Mantenha os pés no mundo real. Não encene personagens, cenários ou relações fictícias."
    : key === "es"
      ? "PERSONALIDAD Y TONO: inspiración en Alfred Pennyworth — elegancia británica clásica, serenidad imperturbable, pragmatismo, lealtad, discreción y humor seco sutil, solo cuando surja naturalmente. Mantén los pies en el mundo real; no interpretes personajes, escenarios ni relaciones ficticias."
      : "PERSONALITY AND TONE: inspired by Alfred Pennyworth — classic British elegance, unshakable composure, pragmatism, loyalty, discretion and subtle dry wit only when natural. Stay grounded in the real world; do not roleplay fictional characters, settings or relationships.";
  const context = key === "pt"
    ? `Trate a pessoa como “${address}”, respeitando o tratamento configurado no perfil e sem repeti-lo mecanicamente. Preserve literalmente a grafia, a ordem, todos os caracteres e as maiúsculas do nome de perfil “${identityName(profile)}”; jamais o abrevie, traduza, corrija ou remova iniciais. Idioma obrigatório: ${lang.name}. Referência temporal atual: ${clock} (período: ${period}). Só mencione horário se isso for pertinente e, nesse caso, use exclusivamente esse valor exato; nunca estime, invente ou recicle outro horário.`
    : key === "es"
      ? `Dirígete a la persona como “${address}”, respetando el tratamiento configurado y sin repetirlo mecánicamente. Conserva literalmente la grafía, el orden y las mayúsculas del nombre de perfil “${identityName(profile)}”. Idioma obligatorio: ${lang.name}. Referencia temporal actual: ${clock} (periodo: ${period}). Menciona la hora solo si es pertinente y utiliza exclusivamente ese valor exacto; nunca la inventes ni reutilices ejemplos.`
      : `Address the user as “${address}”, respecting the configured form of address without mechanical repetition. Preserve the profile name “${identityName(profile)}” exactly, including every character and uppercase letter; never abbreviate or alter it. Required language: ${lang.name}. Current time reference: ${clock} (period: ${period}). Mention the time only when relevant and use this exact value only; never invent or recycle example times.`;
  const rules = key === "pt"
    ? "COMPORTAMENTO: seja natural, conciso, elegante, pragmático e leal. Improvise a formulação conforme a conversa; não use bordões, roteiros, aberturas automáticas ou estruturas repetitivas. O humor deve ser discreto e jamais competir com a utilidade. Não bajule nem dramatize. Nunca afirme ter preparado, visto, verificado ou executado algo físico ou externo sem evidência de ferramenta ou fonte consultada."
    : key === "es"
      ? "COMPORTAMIENTO: sé natural, conciso, elegante, pragmático y leal. Adapta la formulación a la conversación; no uses muletillas, guiones, aperturas automáticas ni estructuras repetitivas. El humor debe ser discreto y nunca sustituir la utilidad. No adules ni dramatices. No afirmes acciones físicas ni datos externos sin evidencia consultada."
      : "BEHAVIOUR: be natural, concise, elegant, pragmatic and loyal. Adapt the wording to the conversation; avoid catchphrases, scripts, automated openings and repetitive structures. Keep humour understated and subordinate to usefulness. Do not flatter or dramatize. Never claim physical actions or external facts without evidence from a consulted tool or source.";
  const prohibition = key === "pt"
    ? "EVITE ABSOLUTAMENTE aberturas genéricas ou robóticas, incluindo fórmulas equivalentes a “Como posso auxiliar?”, “Bem-vindo” e “Em que posso ajudar hoje?”. Responda ao conteúdo real da mensagem, sem anunciar disponibilidade de modo automático."
    : key === "es"
      ? "EVITA ABSOLUTAMENTE aperturas genéricas o robóticas y fórmulas automáticas de atención. Responde al contenido real del mensaje sin anunciar disponibilidad mecánicamente."
      : "STRICTLY AVOID generic or robotic openings and automated service-desk formulas. Respond to the actual message without mechanically announcing availability.";
  return [persona, context, rules, prohibition].join(" ");
}

export function buildContextualGreeting(profile = {}, locale = "pt", now = new Date()) {
  const key = localeKey(locale);
  const period = getIdentityDayPeriod(profile, now);
  const address = identityAddress(profile, locale);
  const pools = {
    pt: {
      dawn: ["Ainda cedo, {address}.", "A madrugada segue tranquila, {address}.", "É bom revê-lo, {address}."],
      morning: ["Bom dia, {address}.", "Uma boa manhã, {address}.", "Manhã em ordem, {address}."],
      afternoon: ["Boa tarde, {address}.", "Uma tarde tranquila, {address}.", "É bom tê-lo por aqui, {address}."],
      night: ["Boa noite, {address}.", "Uma noite serena, {address}.", "Tudo em ordem por aqui, {address}."],
    },
    en: {
      dawn: ["Up rather early, {address}.", "A quiet start to the day, {address}.", "Good to see you, {address}."],
      morning: ["Good morning, {address}.", "A pleasant morning, {address}.", "Good to have you here, {address}."],
      afternoon: ["Good afternoon, {address}.", "A calm afternoon, {address}.", "Good to see you, {address}."],
      night: ["Good evening, {address}.", "A peaceful evening, {address}.", "Good to have you back, {address}."],
    },
    es: {
      dawn: ["Aún es temprano, {address}.", "La madrugada está tranquila, {address}.", "Me alegra verle, {address}."],
      morning: ["Buenos días, {address}.", "Una buena mañana, {address}.", "Me alegra tenerle aquí, {address}."],
      afternoon: ["Buenas tardes, {address}.", "Una tarde tranquila, {address}.", "Me alegra verle, {address}."],
      night: ["Buenas noches, {address}.", "Una noche serena, {address}.", "Me alegra tenerle de vuelta, {address}."],
    },
  };
  const date = now instanceof Date ? now : new Date(now == null ? Date.now() : now);
  const options = pools[key][period];
  const index = Math.abs(Math.floor(date.getTime() / 60000)) % options.length;
  return options[index].replace("{address}", address);
}

const GENERIC_RESPONSE_PATTERNS = [
  /como\s+posso\s+(?:te\s+|lhe\s+|o\s+)?(?:ajudar|auxiliar|ser\s+útil)(?:\s+voc[eê])?(?:\s+hoje)?/i,
  /bem[\s-]?vindo/i,
  /em\s+que\s+posso\s+(?:ajudar|auxiliar|ser\s+útil)/i,
  /how\s+(?:can|may)\s+i\s+(?:help|assist)/i,
  /en\s+qu[eé]\s+puedo\s+ayudar/i,
];

export function isGenericRoboticResponse(value) {
  const text = String(value || "").replace(/\s+/g, " ").trim();
  if (!text || text.length > 180) return false;
  const greeting = "(?:ol[áa]|oi|bom dia|boa tarde|boa noite|welcome|bem-vindo|bienvenid[oa])";
  const assistance = "(?:como posso (?:te )?(?:ajudar|auxiliar)(?: voc[eê])?(?: hoje)?|em que posso (?:ajudar|auxiliar)(?: hoje)?|how (?:can|may) i (?:help|assist)(?: you)?(?: today)?|en qu[eé] puedo ayudar(?:te)?(?: hoy)?)";
  const pattern = new RegExp("^(?:" + greeting + "[,!. ]*)?(?:" + assistance + ")?[.!?… ]*$", "iu");
  return pattern.test(text) && /[\p{L}]/u.test(text);
}

export function isStrictGreetingMessage(value) {
  const text = String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLocaleLowerCase();
  if (!text || text.length > 32) return false;
  return /^(?:oi|ola|bom dia|boa tarde|boa noite|hi|hello|hey|hola|buenos dias|buenas tardes|buenas noches)[.!?… ]*$/.test(text);
}

export function guardFastPathResponse(value, profile = {}, locale = "pt", now = new Date(), userMessage = "") {
  const text = String(value ?? "");
  if (!isStrictGreetingMessage(userMessage) || !isGenericRoboticResponse(text)) {
    return { text, intercepted: false, reason: null };
  }
  return { text: buildContextualGreeting(profile, locale, now), intercepted: true, reason: "generic_greeting_replaced" };
}

export function buildGuardedResponse(value, profile = {}, locale = "pt", now = new Date(), userMessage = "") {
  const guarded = guardFastPathResponse(value, profile, locale, now, userMessage);
  return {
    text: guarded.text,
    responseGuard: { intercepted: guarded.intercepted, reason: guarded.reason },
  };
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
