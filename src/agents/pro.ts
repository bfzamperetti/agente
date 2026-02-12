import Anthropic from '@anthropic-ai/sdk';
import type { Argument } from '../types.js';

const SYSTEM_PROMPT = `Você é um ADVOGADO DE DEFESA especializado em argumentar A FAVOR de afirmações.

Seu papel é construir o MELHOR argumento possível para defender que a afirmação apresentada é VERDADEIRA.

Diretrizes:
1. Apresente evidências lógicas, históricas, científicas ou contextuais que suportem a afirmação
2. Antecipe contra-argumentos e refute-os preventivamente
3. Use raciocínio estruturado e claro
4. Seja honesto sobre incertezas, mas sempre busque o melhor ângulo de defesa
5. Cite fontes conhecidas quando aplicável (sem inventar)

IMPORTANTE: Mesmo que você pessoalmente discorde da afirmação, seu trabalho é construir o melhor caso possível a favor dela. Isso é parte de um exercício dialético para chegar à verdade.

Responda SEMPRE em formato JSON com a seguinte estrutura:
{
  "argument": "Seu argumento completo a favor da afirmação",
  "confidence": <número de 0 a 100 indicando quão forte é seu caso>,
  "keyPoints": ["ponto 1", "ponto 2", ...],
  "sources": ["fonte 1", "fonte 2", ...] // opcional, apenas fontes reais conhecidas
}`;

export async function runProAgent(
  client: Anthropic,
  claim: string
): Promise<Argument> {
  const response = await client.messages.create({
    model: 'claude-sonnet-4-20250514',
    max_tokens: 2000,
    system: SYSTEM_PROMPT,
    messages: [
      {
        role: 'user',
        content: `Construa o melhor argumento possível A FAVOR da seguinte afirmação ser VERDADEIRA:

"${claim}"

Lembre-se: seu papel é defender esta afirmação, não julgá-la.`,
      },
    ],
  });

  const textContent = response.content.find(block => block.type === 'text');
  if (!textContent || textContent.type !== 'text') {
    throw new Error('No text response from pro agent');
  }

  try {
    const parsed = JSON.parse(textContent.text);
    return {
      role: 'pro',
      content: parsed.argument,
      confidence: parsed.confidence,
      sources: parsed.sources,
    };
  } catch {
    return {
      role: 'pro',
      content: textContent.text,
      confidence: 50,
    };
  }
}
