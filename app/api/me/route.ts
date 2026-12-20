import { chatGPTSignInPath, getChatGPTUser } from "../../chatgpt-auth";

export async function GET() {
  const user = await getChatGPTUser();
  const response = Response.json({
    user: user ? { displayName: "来園者" } : null,
    signInPath: user ? null : chatGPTSignInPath("/#community"),
  });
  response.headers.set("cache-control", "private, no-store");
  return response;
}
