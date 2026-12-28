import { Router } from "express";
import { authenticateToken } from "../middleware/authenticate";
import { idempotent } from "../middleware/idempotency";
import { uuidParam } from "../middleware/validateParams";
import {
  listSavingsGoals,
  createSavingsGoal,
  updateSavingsGoal,
  deleteSavingsGoal,
  pauseSavingsGoal,
  resumeSavingsGoal,
  archiveSavingsGoal,
  unarchiveSavingsGoal,
  listDeposits,
  addDeposit,
  deleteDeposit,
  listInvites,
  inviteMember,
  acceptInvite,
  declineInvite,
  removeMember,
} from "../controllers/savings.controller";

const router = Router();

router.use(authenticateToken);
router.param("id", uuidParam);
router.param("depositId", uuidParam);
router.param("userId", uuidParam);

router.get("/",     listSavingsGoals);
router.get("/invites", listInvites);
router.post("/",    idempotent, createSavingsGoal);
router.patch("/:id", updateSavingsGoal);
router.patch("/:id/pause", pauseSavingsGoal);
router.patch("/:id/resume", resumeSavingsGoal);
router.patch("/:id/archive", archiveSavingsGoal);
router.patch("/:id/unarchive", unarchiveSavingsGoal);
router.delete("/:id", deleteSavingsGoal);
router.get("/:id/deposits", listDeposits);
router.post("/:id/deposits", idempotent, addDeposit);
router.delete("/:id/deposits/:depositId", deleteDeposit);
// Shared goal (N4)
router.post("/:id/members", inviteMember);
router.post("/:id/accept", acceptInvite);
router.post("/:id/decline", declineInvite);
router.delete("/:id/members/:userId", removeMember);

export default router;
