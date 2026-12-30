import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useActionError } from "@/components/shell/ActionErrorProvider";
import { settleAction } from "@/lib/actionFailure";
import { readCsrfToken } from "@/utils/csrfCookie";
import { applyMove, type BoardData, removeCard } from "./boardCache";
import { midpoint } from "./boardPosition";
import { moveDealAction } from "./moveAction";
import type { DealMoveInput } from "./schemas";

const BOARD_QUERY_ROOT = "board";
export const ALL_BOARDS_QUERY_KEY = [BOARD_QUERY_ROOT] as const;
export const BOARD_QUERY_KEY = (pipelineId: string) => [BOARD_QUERY_ROOT, pipelineId] as const;

export function useDealMove(pipelineId: string) {
  const client = useQueryClient();
  const reportError = useActionError();
  const key = BOARD_QUERY_KEY(pipelineId);

  function movedCards(before: BoardData, input: DealMoveInput): BoardData {
    if (input.toPipelineId !== undefined) return removeCard(before, input.dealId);
    return applyMove(before, {
      dealId: input.dealId,
      toStageId: input.toStageId,
      boardPosition: midpoint(input.beforePosition, input.afterPosition),
    });
  }

  const mutation = useMutation({
    mutationFn: (input: DealMoveInput) =>
      settleAction(() => moveDealAction(input, readCsrfToken())),

    onMutate: async (input: DealMoveInput) => {
      await client.cancelQueries({ queryKey: key });
      const previous = client.getQueryData<BoardData>(key);
      if (previous !== undefined) client.setQueryData(key, movedCards(previous, input));
      return { previous };
    },

    onSettled: (result, _err, { toPipelineId }, ctx) => {
      if (result?.ok === false) {
        if (ctx?.previous !== undefined) client.setQueryData(key, ctx.previous);
        if (toPipelineId !== undefined) reportError(result.error);
      }
      void client.invalidateQueries({ queryKey: key });
      if (toPipelineId !== undefined) {
        void client.invalidateQueries({ queryKey: BOARD_QUERY_KEY(toPipelineId) });
      }
    },
  });

  return { move: (input: DealMoveInput) => mutation.mutate(input) };
}
