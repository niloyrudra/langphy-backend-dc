import { z } from "zod";
import { BaseEventSchema } from "../base-event.schema.js";

/**
 * lesson.completed.v1
 * Emitted whenever a user lessons in learning
 */
export const LessonCompletedEventSchema = BaseEventSchema.extend({
    event_id: z.string().uuid(),
    event_type: z.literal( "lesson.completed.v1" ),
    event_version: z.literal(1),
    occurred_at: z.string().datetime(),
    user_id: z.string().uuid(),
    payload: z.object({
        category_id: z.string(), // z.uuid(),
        unit_id: z.string(), // z.uuid(),
        session_key: z.string(),
        lesson_id: z.string(), // z.uuid(),
        lesson_order: z.number(),
        session_type: z.enum(["quiz",  "practice", "reading", "writing", "speaking", "listening"]),
        completed: z.boolean(),
        duration_ms: z.number(),
        progress_percent: z.number(),
        score: z.number().min(0).max(100).optional()
    })
});

export type LessonCompletedEvent = z.infer<typeof LessonCompletedEventSchema>;