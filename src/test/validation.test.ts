import { describe, expect, it } from "vitest";
import { isOwnedQueuedJob, mockTitle, validatePrompt, validateStudioSettings } from "@/lib/validation";

describe("Studio job validation", () => {
  it("rejects prompts shorter than 3 characters", () => {
    expect(validatePrompt("  a ")).toBe("Describe your idea in at least 3 characters.");
    expect(validatePrompt("  sky ")).toBeNull();
  });

  it("enforces the 2,000 character prompt limit", () => {
    expect(validatePrompt("a".repeat(2000))).toBeNull();
    expect(validatePrompt("a".repeat(2001))).toBe("Keep your prompt under 2,000 characters.");
  });

  it("accepts only the four supported aspect ratios", () => {
    for (const ratio of ["1:1", "16:9", "9:16", "4:5"]) expect(validateStudioSettings("image", ratio, 6)).toBeNull();
    expect(validateStudioSettings("image", "21:9", 6)).toBe("Choose a supported aspect ratio.");
  });

  it("limits mock videos to 4, 6 or 8 seconds", () => {
    for (const duration of [4, 6, 8]) expect(validateStudioSettings("video", "16:9", duration)).toBeNull();
    expect(validateStudioSettings("video", "16:9", 12)).toBe("Choose a 4, 6 or 8 second duration.");
  });
});

describe("mock worker ownership rule", () => {
  const job = { user_id: "owner-id", status: "queued" };
  it("allows only the owner's queued job", () => {
    expect(isOwnedQueuedJob(job, "owner-id")).toBe(true);
    expect(isOwnedQueuedJob(job, "another-user")).toBe(false);
    expect(isOwnedQueuedJob({ ...job, status: "completed" }, "owner-id")).toBe(false);
  });
});

describe("mock creation titles", () => {
  it("normalises whitespace and limits titles to 56 characters", () => {
    expect(mockTitle("  A   quiet ocean  ")).toBe("A quiet ocean");
    expect(mockTitle("a".repeat(57))).toHaveLength(56);
  });
});
