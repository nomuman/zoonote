import { chatGPTSignInPath, getChatGPTUser } from "../../chatgpt-auth";

export async function GET() {
  const user = await getChatGPTUser();
  const response = Response.json({
    user: user
      ? { displayName: user.displayName, email: user.email }
      : null,
    signInPath: user ? null : chatGPTSignInPath("/"),
  });
  response.headers.set("cache-control", "private, no-store");
  return response;
}
