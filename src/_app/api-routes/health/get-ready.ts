import { checkHealth } from "./get-health";

export function GET(request: Request) {
  return checkHealth(request, true);
}
