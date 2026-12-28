// Passes sign-in, sync and reminder requests to the private engine.
export const onRequest = ({ request, env }) => env.ENGINE.fetch(request);
