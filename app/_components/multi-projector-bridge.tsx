import { useEffect } from "react";
import Matrix from "ml-matrix";
import {
  useTransformContext,
  useTransformerContext,
} from "@/_hooks/use-transform-context";

const EPS = 1e-9;

function sameMatrix(a: Matrix, b: Matrix) {
  const x = a.to1DArray();
  const y = b.to1DArray();
  return x.length === y.length && x.every((v, i) => Math.abs(v - y[i]) < EPS);
}

/**
 * Connects the pattern transform to the sync protocol. The controller reports
 * every change; a follower keeps its transform equal to the controller's, so a
 * stray key press or drag in a follower window can't move the pattern out of
 * line with the other projectors.
 */
export default function MultiProjectorBridge({
  role,
  remoteTransform,
  onTransform,
}: {
  role: "controller" | "follower" | null;
  remoteTransform: Matrix | null;
  onTransform: (m: Matrix) => void;
}) {
  const transform = useTransformContext();
  const transformer = useTransformerContext();

  useEffect(() => {
    if (role === "controller") onTransform(transform);
  }, [role, transform, onTransform]);

  useEffect(() => {
    if (
      role === "follower" &&
      remoteTransform !== null &&
      !sameMatrix(transform, remoteTransform)
    ) {
      transformer.setLocalTransform(remoteTransform);
    }
  }, [role, transform, remoteTransform, transformer]);

  return null;
}
