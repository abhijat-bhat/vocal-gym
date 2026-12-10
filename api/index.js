/* Vocal Gym on Vercel (v0.12): every /api/ request comes here (vercel.json) and is answered by the same code as `npm start`.
   The pages themselves are files, put together by scripts/build-app.js and served by Vercel's network. Settings come from the
   project's environment variables (.env.example). */
import { handle } from '../server/app.js';

export default handle;
