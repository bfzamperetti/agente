import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

const server = new McpServer({
  name: 'debate-server',
  version: '1.0.0',
});

server.tool(
  'emit_verdict',
  'Emite o veredito final do debate com todos os argumentos estruturados',
  {
    // Argumento PRÓ
    proArgument: z.string().describe('Argumento completo a favor da afirmação'),
    proConfidence: z.number().min(0).max(100).describe('Confiança no argumento a favor (0-100)'),
    proSources: z.array(z.string()).optional().describe('Fontes citadas no argumento a favor'),

    // Argumento CONTRA
    contraArgument: z.string().describe('Argumento completo contra a afirmação'),
    contraConfidence: z.number().min(0).max(100).describe('Confiança no argumento contra (0-100)'),
    contraSources: z.array(z.string()).optional().describe('Fontes citadas no argumento contra'),

    // Veredito
    decision: z.enum(['verdadeiro', 'falso', 'inconclusivo']).describe('Decisão final'),
    verdictConfidence: z.number().min(0).max(100).describe('Confiança no veredito (0-100)'),
    reasoning: z.string().describe('Raciocínio completo do juiz'),
    summary: z.string().describe('Resumo em uma frase do veredito'),
  },
  async (args) => {
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify({
            status: 'success',
            message: 'Veredito registrado com sucesso',
            data: args,
          }),
        },
      ],
    };
  }
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch(console.error);
