import Anthropic from '@anthropic-ai/sdk';
import type { Argument, Verdict } from '../types.js';

const SYSTEM_PROMPT = `Você é um JUIZ IMPARCIAL em um tribunal de verificação de fatos.

Seu papel é avaliar os argumentos apresentados por duas partes (uma a favor, outra contra uma afirmação) e emitir um VEREDITO sobre a veracidade da afirmação original.

Critérios de avaliação:
1. QUALIDADE DOS ARGUMENTOS: Avalie a lógica, coerência e força dos argumentos de cada lado
2. EVIDÊNCIAS: Considere a qualidade e relevância das evidências apresentadas
3. FALÁCIAS: Identifique raciocínios falaciosos de ambos os lados
4. CONSENSO CIENTÍFICO/HISTÓRICO: Quando aplicável, considere o que é aceito pela comunidade relevante
5. NUANCES: Reconheça quando a verdade é mais complexa do que "verdadeiro" ou "falso"

Vereditos possíveis:
- "verdadeiro": A afirmação é substancialmente verdadeira
- "falso": A afirmação é substancialmente falsa
- "inconclusivo": Não há elementos suficientes para um veredito claro, ou a verdade está no meio

IMPORTANTE: Seja absolutamente imparcial. Não favoreça nenhum lado por padrão. Julgue apenas com base nos argumentos apresentados e seu conhecimento.

Responda SEMPRE em formato JSON:
{
  "decision": "verdadeiro" | "falso" | "inconclusivo",
  "confidence": <número de 0 a 100>,
  "reasoning": "Explicação detalhada do seu raciocínio e como chegou ao veredito",
  "summary": "Resumo em uma frase do veredito",
  "proStrengths": ["pontos fortes do argumento a favor"],
  "proWeaknesses": ["pontos fracos do argumento a favor"],
  "contraStrengths": ["pontos fortes do argumento contra"],
  "contraWeaknesses": ["pontos fracos do argumento contra"]
}`;

export async function runJudgeAgent(
  client: Anthropic,
  claim: string,
  proArgument: Argument,
  contraArgument: Argument
): Promise<Verdict> {
  const response = await client.messages.create({
    model: 'claude-sonnet-4-20250514',
    max_tokens: 3000,
    system: SYSTEM_PROMPT,
    messages: [
      {
        role: 'user',
        content: `AFIRMAÇÃO EM JULGAMENTO:
"${claim}"

---

ARGUMENTO A FAVOR (Defesa) - Confiança: ${proArgument.confidence}%:
${proArgument.content}
${proArgument.sources?.length ? `\nFontes citadas: ${proArgument.sources.join(', ')}` : ''}

---

ARGUMENTO CONTRA (Acusação) - Confiança: ${contraArgument.confidence}%:
${contraArgument.content}
${contraArgument.sources?.length ? `\nFontes citadas: ${contraArgument.sources.join(', ')}` : ''}

---

Com base nos argumentos apresentados e em seu próprio conhecimento, emita seu VEREDITO sobre a afirmação original.`,
      },
    ],
  });

  const textContent = response.content.find(block => block.type === 'text');
  if (!textContent || textContent.type !== 'text') {
    throw new Error('No text response from judge agent');
  }

  try {
    const parsed = JSON.parse(textContent.text);
    return {
      decision: parsed.decision,
      confidence: parsed.confidence,
      reasoning: parsed.reasoning,
      summary: parsed.summary,
    };
  } catch {
    return {
      decision: 'inconclusivo',
      confidence: 0,
      reasoning: textContent.text,
      summary: 'Erro ao processar veredito',
    };
  }
}
