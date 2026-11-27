import type { AssignmentTransition } from "@oloodi/shared";
import { Router, type RequestHandler } from "express";
import { parseBody, parseParams } from "../../lib/validate";
import {
  assignmentParams,
  cancelBody,
  inviteBody,
  shiftParams,
  workerActionBody,
} from "../schemas";
import { inviteAllUninvited, inviteWorker, transitionAssignment } from "./assignment.service";

// Mounted at /api/shifts/:shiftId/assignments
export const assignmentRouter = Router({ mergeParams: true });

/** Manager invites a worker (creates the assignment, or re-invites). */
assignmentRouter.post("/", async (req, res) => {
  const { shiftId } = parseParams(req, shiftParams);
  const { workerId } = parseBody(req, inviteBody);
  res.status(201).json(await inviteWorker({ shiftId, workerId }));
});

/** Manager invites every worker not yet invited to the shift, in one transaction. */
assignmentRouter.post("/invite-all", async (req, res) => {
  const { shiftId } = parseParams(req, shiftParams);
  const result = await inviteAllUninvited({ shiftId });
  res.status(result.invited.length > 0 ? 201 : 200).json(result);
});

/** Worker-initiated transitions. */
const workerTransition =
  (action: Exclude<AssignmentTransition, "cancel">): RequestHandler =>
  async (req, res) => {
    const params = parseParams(req, assignmentParams);
    const { workerId } = parseBody(req, workerActionBody);
    res.json(await transitionAssignment({ ...params, action, actor: "worker", workerId }));
  };

assignmentRouter.post("/:assignmentId/accept", workerTransition("accept"));
assignmentRouter.post("/:assignmentId/decline", workerTransition("decline"));
assignmentRouter.post("/:assignmentId/check-in", workerTransition("check_in"));
assignmentRouter.post("/:assignmentId/check-out", workerTransition("check_out"));

/** Either side can cancel: the manager removes a worker, or a worker drops out. */
assignmentRouter.post("/:assignmentId/cancel", async (req, res) => {
  const params = parseParams(req, assignmentParams);
  const body = parseBody(req, cancelBody);
  res.json(
    await transitionAssignment({
      ...params,
      action: "cancel",
      actor: body.actor,
      workerId: body.actor === "worker" ? body.workerId : undefined,
    }),
  );
});
