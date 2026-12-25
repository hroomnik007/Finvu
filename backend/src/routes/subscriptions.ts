import { Router } from "express";
import { authenticateToken } from "../middleware/authenticate";
import { suggestionsLimiter } from "../lib/accountLimits";
import { listSuggestions, dismissSuggestion } from "../controllers/subscriptions.controller";

const router = Router();

router.use(authenticateToken);

router.get("/suggestions", suggestionsLimiter, listSuggestions);
router.post("/dismissals", dismissSuggestion);

export default router;
