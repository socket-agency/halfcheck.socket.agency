import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { buildMcpContext } from "@/lib/mcp/context";
import { createMcpServer } from "@/lib/mcp/server";

const rpcError = (status: number, message: string) =>
  new Response(JSON.stringify({ jsonrpc: "2.0", error: { code: -32000, message }, id: null }), {
    status,
    headers: { "Content-Type": "application/json" },
  });

/** Stateless Streamable HTTP: every request authenticates with its Bearer key and gets a fresh server. */
async function handleMcpRequest(request: Request): Promise<Response> {
  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim();
  if (!token) return rpcError(401, "Unauthorized: missing Bearer token");

  const built = await buildMcpContext(token);
  if ("error" in built) return rpcError(built.error.status, built.error.message);

  const server = createMcpServer(built.ctx);
  const transport = new WebStandardStreamableHTTPServerTransport();
  await server.connect(transport);
  return transport.handleRequest(request, {
    authInfo: { token, clientId: built.ctx.userId, scopes: [built.ctx.role] },
  });
}

export async function POST(request: Request) {
  return handleMcpRequest(request);
}

export async function GET(request: Request) {
  return handleMcpRequest(request);
}

export async function DELETE(request: Request) {
  return handleMcpRequest(request);
}
