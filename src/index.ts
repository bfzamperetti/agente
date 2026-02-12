import 'dotenv/config';
import { query } from '@anthropic-ai/claude-agent-sdk';
import { addEntry, generateId, getStats, loadDataset } from './dataset.js';
import type { DebateRecord, Argument, Verdict } from './types.js';

const SYSTEM_PROMPT = `Você é o COORDENADOR de um tribunal de verificação de fatos.

Seu trabalho é orquestrar um debate estruturado para avaliar se uma afirmação é verdadeira ou falsa.

O processo funciona assim:
1. Primeiro, você assume o papel de ADVOGADO DE DEFESA e constrói o melhor argumento A FAVOR da afirmação
2. Depois, você assume o papel de PROMOTOR e constrói o melhor argumento CONTRA a afirmação
3. Por fim, você assume o papel de JUIZ IMPARCIAL e avalia os argumentos para emitir um veredito

Para cada papel, seja rigoroso e construa os melhores argumentos possíveis, mesmo que você pessoalmente discorde.

Ao final, você DEVE chamar a ferramenta 'emit_verdict' com o resultado estruturado do debate.`;

async function evaluateClaim(claim: string): Promise<DebateRecord | null> {
  console.log('\n' + '═'.repeat(60));
  console.log('📋 AFIRMAÇÃO EM ANÁLISE:');
  console.log(`"${claim}"`);
  console.log('═'.repeat(60) + '\n');

  console.log('⚖️  Iniciando debate com agentes...\n');

  let proArgument: Argument | null = null;
  let contraArgument: Argument | null = null;
  let verdict: Verdict | null = null;

  const userPrompt = `Analise a seguinte afirmação e conduza o debate completo:

"${claim}"

Siga estes passos:

## PASSO 1: ARGUMENTO A FAVOR (Advogado de Defesa)
Construa o melhor argumento possível defendendo que a afirmação é VERDADEIRA.
- Apresente evidências lógicas, históricas, científicas
- Cite fontes conhecidas quando aplicável
- Dê uma nota de confiança de 0 a 100

## PASSO 2: ARGUMENTO CONTRA (Promotor)
Construa o melhor argumento possível demonstrando que a afirmação é FALSA.
- Identifique falácias, inconsistências ou erros
- Apresente contra-evidências
- Dê uma nota de confiança de 0 a 100

## PASSO 3: VEREDITO (Juiz)
Avalie imparcialmente os dois argumentos e emita seu veredito.
- Decisão: "verdadeiro", "falso" ou "inconclusivo"
- Explique seu raciocínio

Ao final, OBRIGATORIAMENTE chame a ferramenta emit_verdict com todos os dados estruturados.`;

  try {
    for await (const message of query({
      prompt: userPrompt,
      options: {
        systemPrompt: SYSTEM_PROMPT,
        allowedTools: ['mcp__debate__emit_verdict'],
        maxTurns: 5,
        sandbox: {
          enabled: true,
          autoAllowBashIfSandboxed: true,
          network: {
            allowManagedDomainsOnly: true,
          },
        },
        mcpServers: {
          debate: {
            type: 'stdio',
            command: 'node',
            args: ['--import', 'tsx', 'src/mcp-server.ts'],
            env: Object.fromEntries(
              Object.entries(process.env).filter(([, v]) => v !== undefined)
            ) as Record<string, string>,
          },
        },
      },
    })) {
      if (message.type === 'assistant' && message.message?.content) {
        for (const block of message.message.content) {
          if ('text' in block && block.text) {
            console.log(block.text);
          }
          if ('name' in block && block.name === 'mcp__debate__emit_verdict') {
            const input = (block as any).input;
            if (input) {
              proArgument = {
                role: 'pro',
                content: input.proArgument,
                confidence: input.proConfidence,
                sources: input.proSources,
              };
              contraArgument = {
                role: 'contra',
                content: input.contraArgument,
                confidence: input.contraConfidence,
                sources: input.contraSources,
              };
              verdict = {
                decision: input.decision,
                confidence: input.verdictConfidence,
                reasoning: input.reasoning,
                summary: input.summary,
              };
            }
          }
        }
      }
    }
  } catch (error) {
    console.error('Erro durante o debate:', error);
    return null;
  }

  if (!proArgument || !contraArgument || !verdict) {
    console.error('❌ Debate incompleto - dados faltando');
    return null;
  }

  console.log('\n' + '═'.repeat(60));
  console.log('📜 RESULTADO FINAL\n');

  const emoji =
    verdict.decision === 'verdadeiro'
      ? '✅'
      : verdict.decision === 'falso'
        ? '❌'
        : '❓';

  console.log(`${emoji} DECISÃO: ${verdict.decision.toUpperCase()}`);
  console.log(`📊 Confiança: ${verdict.confidence}%`);
  console.log('\n📝 Resumo:', verdict.summary);
  console.log('═'.repeat(60) + '\n');

  const record: DebateRecord = {
    id: generateId(),
    timestamp: new Date().toISOString(),
    claim,
    rounds: [],
    proArgument,
    contraArgument,
    verdict,
  };

  addEntry(record);
  console.log(`💾 Registro salvo no dataset (ID: ${record.id})\n`);

  return record;
}

function showStats(): void {
  const stats = getStats();
  console.log('\n📊 ESTATÍSTICAS DO DATASET\n');
  console.log(`Total de análises: ${stats.total}`);
  console.log(`├─ Verdadeiro: ${stats.verdadeiro}`);
  console.log(`├─ Falso: ${stats.falso}`);
  console.log(`├─ Inconclusivo: ${stats.inconclusivo}`);
  console.log(`└─ Revisados por humano: ${stats.reviewed}\n`);
}

function showHistory(limit = 10): void {
  const dataset = loadDataset();
  const recent = dataset.slice(-limit).reverse();

  console.log(`\n📜 ÚLTIMAS ${Math.min(limit, recent.length)} ANÁLISES\n`);

  for (const entry of recent) {
    const emoji =
      entry.verdict.decision === 'verdadeiro'
        ? '✅'
        : entry.verdict.decision === 'falso'
          ? '❌'
          : '❓';

    console.log(`${emoji} [${entry.verdict.decision}] "${entry.claim.substring(0, 50)}..."`);
    console.log(`   ID: ${entry.id} | ${new Date(entry.timestamp).toLocaleString()}\n`);
  }
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);

  if (args.length === 0) {
    console.log(`
╔══════════════════════════════════════════════════════════╗
║       SISTEMA DE VERIFICAÇÃO DE AFIRMAÇÕES               ║
║           Claude Agent SDK - Debate Multi-Agentes        ║
╚══════════════════════════════════════════════════════════╝

Uso:
  npm run dev "<afirmação>"     Avaliar uma afirmação
  npm run dev --stats           Ver estatísticas do dataset
  npm run dev --history [n]     Ver últimas n análises
  npm run dev --export          Exportar dataset formatado

Exemplos:
  npm run dev "A Terra é redonda"
  npm run dev "O café faz mal para a saúde"
  npm run dev "Bitcoin é uma moeda deflacionária"
`);
    return;
  }

  if (args[0] === '--stats') {
    showStats();
    return;
  }

  if (args[0] === '--history') {
    const limit = parseInt(args[1]) || 10;
    showHistory(limit);
    return;
  }

  if (args[0] === '--export') {
    const dataset = loadDataset();
    console.log(JSON.stringify(dataset, null, 2));
    return;
  }

  const claim = args.join(' ');
  await evaluateClaim(claim);
}

main().catch(console.error);
