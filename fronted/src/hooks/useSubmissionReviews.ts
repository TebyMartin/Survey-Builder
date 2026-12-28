import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  approveSubmissionReview,
  getAdminSubmissions,
  getSubmissionsForReview,
  requestSubmissionReview,
} from "../service/submissionReviews.service";

export function useSubmissionsForReview(enabled = true) {
  return useQuery({
    queryKey: ["submission-reviews"],
    queryFn: getSubmissionsForReview,
    enabled,
  });
}

export function useAdminSubmissions(enabled = true) {
  return useQuery({
    queryKey: ["admin-interviews"],
    queryFn: getAdminSubmissions,
    enabled,
  });
}

export function useRequestSubmissionReview() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      submissionId,
      comment,
    }: {
      submissionId: string;
      comment: string;
    }) => requestSubmissionReview(submissionId, comment),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["submission-reviews"] }),
  });
}

export function useApproveSubmissionReview() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: approveSubmissionReview,
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["submission-reviews"] }),
  });
}
