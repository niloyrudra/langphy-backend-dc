import { z } from "zod";

/**
 * streak.updated.v1
 * Emitted whenever a user's streak changes
 */
export const StreakUpdatedEventSchema = z.object({
  event_id: z.string().uuid(),
  event_type: z.literal("streak.updated.v1"),
  event_version: z.literal(1),
  occurred_at: z.coerce.date(),
  user_id: z.string().uuid(),
  payload: z.object({
    current_streak: z.number().int().nonnegative(),
    longest_streak: z.number().int().nonnegative(),
    last_activity_date: z.coerce.date().nullable(), // z.string().datetime().nullable(),
    is_active: z.boolean().default(true),
  }),
});

export type StreakUpdatedEvent = z.infer<typeof StreakUpdatedEventSchema>;