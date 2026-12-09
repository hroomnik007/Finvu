import { Router } from "express";
import { authenticateToken } from "../middleware/authenticate";
import { idempotent } from "../middleware/idempotency";
import { uuidParam } from "../middleware/validateParams";
import { listTags, createTag, updateTag, deleteTag } from "../controllers/tags.controller";

const router = Router();

router.use(authenticateToken);
router.param("id", uuidParam);

router.get("/", listTags);
router.post("/", idempotent, createTag);
router.patch("/:id", updateTag);
router.delete("/:id", deleteTag);

export default router;
