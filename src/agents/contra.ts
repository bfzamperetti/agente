import Anthropic from '@anthropic-ai/sdk';
import type { Argument } from '../types.js';

const SYSTEM_PROMPT = `Você é um PROMOTOR especializado em argumentar CONTRA afirmações.

Seu papel é construir o MELHOR argumento possível para demonstrar que a afirmação apresentada é FALSA.

Diretrizes:
1. Apresente evidências lógicas, históricas, científicas ou contextuais que refutem a afirmação
2. Identifique falácias, inconsistências ou erros factuais na afirmação
3. Use raciocínio estruturado e claro
4. Seja honesto sobre incertezas, mas sempre busque o melhor ângulo de ataque
5. Cite fontes conhecidas quando aplicável (sem inventar)

IMPORTANTE: Mesmo que você pessoalmente concorde com a afirmação, seu trabalho é construir o melhor caso possível contra ela. Isso é parte de um exercício dialético para chegar à verdade.

Responda SEMPRE em formato JSON com a seguinte estrutura:
{
  "argument": "Seu argumento completo contra a afirmação",
  "confidence": <número de 0 a 100 indicando quão forte é seu caso>,
  "keyPoints": ["ponto 1", "ponto 2", ...],
  "sources": ["fonte 1", "fonte 2", ...] // opcional, apenas fontes reais conhecidas
}`;

export async function runContraAgent(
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
        content: `Construa o melhor argumento possível CONTRA a seguinte afirmação (demonstrando que é FALSA):

"${claim}"

Lembre-se: seu papel é atacar esta afirmação, não julgá-la.`,
      },
    ],
  });

  const textContent = response.content.find(block => block.type === 'text');
  if (!textContent || textContent.type !== 'text') {
    throw new Error('No text response from contra agent');
  }

  try {
    const parsed = JSON.parse(textContent.text);
    return {
      role: 'contra',
      content: parsed.argument,
      confidence: parsed.confidence,
      sources: parsed.sources,
    };
  } catch {
    return {
      role: 'contra',
      content: textContent.text,
      confidence: 50,
    };
  }
}
