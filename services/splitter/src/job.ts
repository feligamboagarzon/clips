// Progress updates for the splitJobs/{jobId} document the client watches live.

import * as admin from "firebase-admin";

export type JobStatus =
  | "queued"
  | "processing"
  | "done"
  | "error";

export type JobPhase =
  | "downloading"
  | "analyzing"
  | "cutting"
  | "done";

export interface JobUpdate {
  status?: JobStatus;
  phase?: JobPhase;
  progress?: number; // 0..100
  sourceDuration?: number;
  detectedCount?: number;
  createdPostIds?: string[];
  strategy?: string;
  error?: string | null;
}

export async function updateJob(jobId: string, patch: JobUpdate): Promise<void> {
  await admin
    .firestore()
    .collection("splitJobs")
    .doc(jobId)
    .set(
      { ...patch, updatedAt: admin.firestore.FieldValue.serverTimestamp() },
      { merge: true }
    );
}
