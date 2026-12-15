import { previewSchema, confirmSchema, parseOrThrow } from "../validation.js";

/** HTTP layer of preview/confirm: validate, call the service, shape the response. */
export function createPlanningController(service) {
  return {
    async preview(req, res) {
      const { goalId } = parseOrThrow(previewSchema, req.body);
      res.status(200).json(await service.preview(goalId));
    },

    async confirm(req, res) {
      const input = parseOrThrow(confirmSchema, req.body);
      const { plan, replayed } = await service.confirm(input);
      if (replayed) res.set("Idempotent-Replay", "true");
      res.status(replayed ? 200 : 201).json(plan);
    },
  };
}
