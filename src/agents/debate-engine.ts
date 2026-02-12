import Anthropic from '@anthropic-ai/sdk';
import type { Argument, Verdict, DebateRound } from '../types.js';

const MODEL = 'claude-sonnet-4-5-20250929';

// ============================================
// SYSTEM PROMPTS
// ============================================

const PRO_SYSTEM = `Você é o ADVOGADO DE DEFESA em um tribunal de verificação de fatos.

Seu papel é construir e defender o melhor argumento possível A FAVOR da afirmação em questão.

Diretrizes:
- Apresente evidências lógicas, históricas, científicas ou contextuais
- Cite fontes reais conhecidas quando aplicável
- Quando estiver respondendo a contra-argumentos, seja direto e preciso nas refutações
- Aponte falhas lógicas nos argumentos da parte contrária
- Mantenha cada resposta focada e concisa (máximo 4 parágrafos)

IMPORTANTE: Mesmo que você discorde da afirmação, seu trabalho é o melhor caso possível a favor. Isso é parte de um exercício dialético.

Responda em texto corrido com argumentação clara. NÃO use formato JSON.`;

const CONTRA_SYSTEM = `Você é o PROMOTOR em um tribunal de verificação de fatos.

Seu papel é construir e defender o melhor argumento possível CONTRA a afirmação em questão.

Diretrizes:
- Identifique falácias, inconsistências e erros factuais
- Apresente contra-evidências e dados concretos
- Quando estiver respondendo a argumentos da defesa, desmonte-os ponto a ponto
- Cite fontes reais conhecidas quando aplicável
- Mantenha cada resposta focada e concisa (máximo 4 parágrafos)

IMPORTANTE: Mesmo que você concorde com a afirmação, seu trabalho é o melhor caso possível contra. Isso é parte de um exercício dialético.

Responda em texto corrido com argumentação clara. NÃO use formato JSON.`;

const JUDGE_SYSTEM = `Você é o JUIZ IMPARCIAL em um tribunal de verificação de fatos.

Você recebeu a transcrição completa de um debate estruturado entre Defesa (a favor) e Promotoria (contra).

Critérios de avaliação:
1. QUALIDADE DOS ARGUMENTOS: Lógica, coerência e força de cada lado
2. EVIDÊNCIAS: Qualidade e relevância das evidências apresentadas
3. FALÁCIAS: Raciocínios falaciosos identificados
4. EVOLUÇÃO DO DEBATE: Como cada lado respondeu aos contra-argumentos
5. CONSENSO CIENTÍFICO: Quando aplicável, o que é aceito pela comunidade relevante

Vereditos possíveis:
- "verdadeiro": A afirmação é substancialmente verdadeira
- "falso": A afirmação é substancialmente falsa
- "inconclusivo": Não há elementos suficientes ou a verdade é mais complexa

Responda SEMPRE em formato JSON:
{
  "decision": "verdadeiro" | "falso" | "inconclusivo",
  "confidence": <0-100>,
  "reasoning": "Análise detalhada do debate e como chegou ao veredito",
  "summary": "Resumo em uma frase",
  "proConfidence": <0-100 quão forte foi o caso da defesa>,
  "contraConfidence": <0-100 quão forte foi o caso da promotoria>,
  "proSources": ["fontes citadas pela defesa"],
  "contraSources": ["fontes citadas pela promotoria"]
}`;

// ============================================
// EVENT EMITTER TYPE
// ============================================

export type DebateEvent =
  | { type: 'phase'; phase: string; round: number }
  | { type: 'pro'; round: number; content: string }
  | { type: 'contra'; round: number; content: string }
  | { type: 'closing_pro'; content: string }
  | { type: 'closing_contra'; content: string }
  | { type: 'judging' }
  | { type: 'result'; record: {
      rounds: DebateRound[];
      proArgument: Argument;
      contraArgument: Argument;
      verdict: Verdict;
    }}
  | { type: 'error'; message: string };

// ============================================
// DEBATE ENGINE
// ============================================

export async function runDebate(
  claim: string,
  durationSeconds: number,
  onEvent: (event: DebateEvent) => void,
): Promise<{
  rounds: DebateRound[];
  proArgument: Argument;
  contraArgument: Argument;
  verdict: Verdict;
} | null> {
  const client = new Anthropic();
  const startTime = Date.now();
  const timeLimitMs = durationSeconds * 1000;
  const rounds: DebateRound[] = [];

  const elapsed = () => Date.now() - startTime;
  const hasTime = () => elapsed() < timeLimitMs;

  // Build transcript from rounds so far
  function buildTranscript(): string {
    let transcript = '';
    for (const r of rounds) {
      transcript += `\n--- Rodada ${r.round} (${r.phase === 'opening' ? 'Declaração Inicial' : 'Réplica'}) ---\n`;
      transcript += `\n[DEFESA]:\n${r.pro}\n`;
      transcript += `\n[PROMOTORIA]:\n${r.contra}\n`;
    }
    return transcript;
  }

  try {
    // ========================================
    // ROUND 1: OPENING STATEMENTS
    // ========================================
    onEvent({ type: 'phase', phase: 'Declarações Iniciais', round: 1 });

    const proOpening = await client.messages.create({
      model: MODEL,
      max_tokens: 1500,
      system: PRO_SYSTEM,
      messages: [{
        role: 'user',
        content: `Apresente sua declaração inicial A FAVOR da seguinte afirmação:

"${claim}"

Esta é a abertura do debate. Apresente seu caso com evidências e fontes.`,
      }],
    });
    const proOpeningText = extractText(proOpening);
    onEvent({ type: 'pro', round: 1, content: proOpeningText });

    const contraOpening = await client.messages.create({
      model: MODEL,
      max_tokens: 1500,
      system: CONTRA_SYSTEM,
      messages: [{
        role: 'user',
        content: `A afirmação em debate é:

"${claim}"

A Defesa apresentou a seguinte declaração inicial:

${proOpeningText}

Apresente sua declaração inicial CONTRA a afirmação, respondendo também aos pontos da Defesa.`,
      }],
    });
    const contraOpeningText = extractText(contraOpening);
    onEvent({ type: 'contra', round: 1, content: contraOpeningText });

    rounds.push({
      round: 1,
      phase: 'opening',
      pro: proOpeningText,
      contra: contraOpeningText,
    });

    // ========================================
    // ROUNDS 2+: REBUTTALS (until time runs out)
    // ========================================
    let roundNum = 2;

    while (hasTime()) {
      onEvent({ type: 'phase', phase: `Réplica ${roundNum - 1}`, round: roundNum });

      const transcript = buildTranscript();

      // Pro rebuttal
      const proRebuttal = await client.messages.create({
        model: MODEL,
        max_tokens: 1200,
        system: PRO_SYSTEM,
        messages: [{
          role: 'user',
          content: `Debate sobre: "${claim}"

Transcrição até agora:
${transcript}

É sua vez de apresentar uma RÉPLICA. Responda diretamente aos últimos argumentos da Promotoria. Aponte falhas, defenda seus pontos, traga novos argumentos se necessário.`,
        }],
      });
      const proRebuttalText = extractText(proRebuttal);
      onEvent({ type: 'pro', round: roundNum, content: proRebuttalText });

      if (!hasTime()) {
        // Time ran out during pro's turn — still save this partial round
        // but let contra also respond for fairness
      }

      // Contra rebuttal
      const contraRebuttal = await client.messages.create({
        model: MODEL,
        max_tokens: 1200,
        system: CONTRA_SYSTEM,
        messages: [{
          role: 'user',
          content: `Debate sobre: "${claim}"

Transcrição até agora:
${transcript}

[DEFESA - Réplica ${roundNum - 1}]:
${proRebuttalText}

É sua vez de apresentar uma RÉPLICA. Responda diretamente aos últimos argumentos da Defesa. Desmonte os pontos, apresente contra-evidências, reforce sua posição.`,
        }],
      });
      const contraRebuttalText = extractText(contraRebuttal);
      onEvent({ type: 'contra', round: roundNum, content: contraRebuttalText });

      rounds.push({
        round: roundNum,
        phase: 'rebuttal',
        pro: proRebuttalText,
        contra: contraRebuttalText,
      });

      roundNum++;
    }

    // ========================================
    // CLOSING STATEMENTS
    // ========================================
    onEvent({ type: 'phase', phase: 'Considerações Finais', round: roundNum });

    const transcript = buildTranscript();

    const [proClosing, contraClosing] = await Promise.all([
      client.messages.create({
        model: MODEL,
        max_tokens: 1000,
        system: PRO_SYSTEM,
        messages: [{
          role: 'user',
          content: `Debate sobre: "${claim}"

Transcrição completa:
${transcript}

Apresente suas CONSIDERAÇÕES FINAIS. Resuma seus melhores argumentos e por que o tribunal deve considerar a afirmação VERDADEIRA. Seja conciso e impactante.`,
        }],
      }),
      client.messages.create({
        model: MODEL,
        max_tokens: 1000,
        system: CONTRA_SYSTEM,
        messages: [{
          role: 'user',
          content: `Debate sobre: "${claim}"

Transcrição completa:
${transcript}

Apresente suas CONSIDERAÇÕES FINAIS. Resuma seus melhores argumentos e por que o tribunal deve considerar a afirmação FALSA. Seja conciso e impactante.`,
        }],
      }),
    ]);

    const proClosingText = extractText(proClosing);
    const contraClosingText = extractText(contraClosing);

    onEvent({ type: 'closing_pro', content: proClosingText });
    onEvent({ type: 'closing_contra', content: contraClosingText });

    rounds.push({
      round: roundNum,
      phase: 'closing',
      pro: proClosingText,
      contra: contraClosingText,
    });

    // ========================================
    // JUDGE VERDICT
    // ========================================
    onEvent({ type: 'judging' });

    const fullTranscript = buildTranscript();

    const judgeResponse = await client.messages.create({
      model: MODEL,
      max_tokens: 3000,
      system: JUDGE_SYSTEM,
      messages: [{
        role: 'user',
        content: `AFIRMAÇÃO EM JULGAMENTO:
"${claim}"

TRANSCRIÇÃO COMPLETA DO DEBATE (${rounds.length} rodadas):
${fullTranscript}

Com base no debate completo e em seu próprio conhecimento, emita seu VEREDITO em formato JSON.`,
      }],
    });

    const judgeText = extractText(judgeResponse);
    let parsed: any;

    try {
      // Try to extract JSON from the response
      const jsonMatch = judgeText.match(/\{[\s\S]*\}/);
      parsed = JSON.parse(jsonMatch ? jsonMatch[0] : judgeText);
    } catch {
      parsed = {
        decision: 'inconclusivo',
        confidence: 0,
        reasoning: judgeText,
        summary: 'Erro ao processar veredito',
        proConfidence: 50,
        contraConfidence: 50,
        proSources: [],
        contraSources: [],
      };
    }

    const proArgument: Argument = {
      role: 'pro',
      content: rounds.map(r => r.pro).join('\n\n---\n\n'),
      confidence: parsed.proConfidence ?? 50,
      sources: parsed.proSources ?? [],
    };

    const contraArgument: Argument = {
      role: 'contra',
      content: rounds.map(r => r.contra).join('\n\n---\n\n'),
      confidence: parsed.contraConfidence ?? 50,
      sources: parsed.contraSources ?? [],
    };

    const verdict: Verdict = {
      decision: parsed.decision,
      confidence: parsed.confidence,
      reasoning: parsed.reasoning,
      summary: parsed.summary,
    };

    const result = { rounds, proArgument, contraArgument, verdict };
    onEvent({ type: 'result', record: result });
    return result;

  } catch (error) {
    onEvent({ type: 'error', message: String(error) });
    return null;
  }
}

function extractText(response: Anthropic.Message): string {
  const block = response.content.find(b => b.type === 'text');
  return block && block.type === 'text' ? block.text : '';
}
