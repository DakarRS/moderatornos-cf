// Admin UI assembler. The page shell is in ui_page.js; the client script is joined from ui_*.js in order.
// The ui_*.js files hold browser code inside template strings, so they cannot contain backticks, ${ or single backslashes.
import PAGE from './ui_page.js';
import core from './ui_core.js';
import auth from './ui_auth.js';
import views from './ui_views.js';
import solutions from './ui_solutions.js';
export { PAGE };
export const APP_JS = core + auth + views + solutions;
