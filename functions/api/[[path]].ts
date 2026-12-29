import { type Env, handle } from '../../server/api';

export const onRequest = ({ request, env }: { request: Request; env: Env }): Promise<Response> =>
  handle(request, env);
