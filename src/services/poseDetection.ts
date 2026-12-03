/**
 * MediaPipe Pose Landmarker Service for MIRRORA Smart Mirror
 * Uses official @mediapipe/tasks-vision package for real-time on-device body landmark detection.
 */

import { FilesetResolver, PoseLandmarker, PoseLandmarkerResult } from '@mediapipe/tasks-vision';
import { GarmentCategory } from '../types';

export type TrackingStatus =
  | 'camera_off'
  | 'initializing_ai'
  | 'looking_for_body'
  | 'body_detected'
  | 'tracking_lost';

export interface BodyPoseTransform {
  // World space positions for Three.js (mirrored for self-view)
  position: { x: number; y: number; z: number };
  rotation: { x: number; y: number; z: number };
  scale: number;
  confidence: number;
  shoulderWidth: number;
  torsoHeight: number;
  landmarks: { x: number; y: number; z: number; visibility: number }[];
}

let poseLandmarkerInstance: PoseLandmarker | null = null;
let isInitializing = false;
let initPromise: Promise<PoseLandmarker | null> | null = null;

// WASM & Model CDN Assets (Official Google MediaPipe URLs)
const WASM_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm';
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';

/**
 * Initialize PoseLandmarker with GPU delegate and fallback to CPU for integrated graphics.
 */
export async function getPoseLandmarker(): Promise<PoseLandmarker | null> {
  if (poseLandmarkerInstance) return poseLandmarkerInstance;
  if (isInitializing && initPromise) return initPromise;

  isInitializing = true;
  initPromise = (async () => {
    try {
      const vision = await FilesetResolver.forVisionTasks(WASM_URL);

      // Try GPU delegate first, fallback to CPU if WebGL context limits hit
      try {
        poseLandmarkerInstance = await PoseLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: MODEL_URL,
            delegate: 'GPU',
          },
          runningMode: 'VIDEO',
          numPoses: 1,
          minPoseDetectionConfidence: 0.5,
          minPosePresenceConfidence: 0.5,
          minTrackingConfidence: 0.5,
        });
      } catch (gpuErr) {
        console.warn('MediaPipe GPU initialization failed, falling back to CPU:', gpuErr);
        poseLandmarkerInstance = await PoseLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: MODEL_URL,
            delegate: 'CPU',
          },
          runningMode: 'VIDEO',
          numPoses: 1,
          minPoseDetectionConfidence: 0.5,
          minPosePresenceConfidence: 0.5,
          minTrackingConfidence: 0.5,
        });
      }

      isInitializing = false;
      return poseLandmarkerInstance;
    } catch (err) {
      console.error('Failed to initialize MediaPipe PoseLandmarker:', err);
      isInitializing = false;
      return null;
    }
  })();

  return initPromise;
}

/**
 * Clean up landmarker instance
 */
export function disposePoseLandmarker(): void {
  if (poseLandmarkerInstance) {
    try {
      poseLandmarkerInstance.close();
    } catch {
      // ignore
    }
    poseLandmarkerInstance = null;
  }
  isInitializing = false;
  initPromise = null;
}

/**
 * Key landmark indices in MediaPipe Pose:
 * 11: left_shoulder
 * 12: right_shoulder
 * 13: left_elbow
 * 14: right_elbow
 * 15: left_wrist
 * 16: right_wrist
 * 23: left_hip
 * 24: right_hip
 * 25: left_knee
 * 26: right_knee
 * 27: left_ankle
 * 28: right_ankle
 */
const LANDMARK_INDICES = {
  NOSE: 0,
  LEFT_SHOULDER: 11,
  RIGHT_SHOULDER: 12,
  LEFT_ELBOW: 13,
  RIGHT_ELBOW: 14,
  LEFT_WRIST: 15,
  RIGHT_WRIST: 16,
  LEFT_HIP: 23,
  RIGHT_HIP: 24,
  LEFT_KNEE: 25,
  RIGHT_KNEE: 26,
  LEFT_ANKLE: 27,
  RIGHT_ANKLE: 28,
};

/**
 * Calculates smoothed 3D transform for garment positioning based on detected body landmarks.
 * In a mirror view, the camera image is flipped horizontally (mirrored), so X is inverted.
 */
export function extractBodyPoseTransform(
  result: PoseLandmarkerResult,
  cameraAspect: number,
  category: GarmentCategory = 'jackets'
): BodyPoseTransform | null {
  if (!result.landmarks || result.landmarks.length === 0) return null;

  const landmarks = result.landmarks[0];
  if (!landmarks || landmarks.length < 25) return null;

  const ls = landmarks[LANDMARK_INDICES.LEFT_SHOULDER];
  const rs = landmarks[LANDMARK_INDICES.RIGHT_SHOULDER];
  const lh = landmarks[LANDMARK_INDICES.LEFT_HIP];
  const rh = landmarks[LANDMARK_INDICES.RIGHT_HIP];

  // Check shoulder visibility
  const shoulderConfidence = Math.min(ls.visibility ?? 0.8, rs.visibility ?? 0.8);
  if (shoulderConfidence < 0.3) return null;

  // In mirror reflection (CSS -scale-x-100), user's right shoulder appears on screen-left,
  // and user's left shoulder appears on screen-right.
  // Normalized coords: x in [0, 1] (0=left, 1=right of raw video frame)
  // Mirrored x: (1 - x)
  const lsX = 1 - ls.x;
  const rsX = 1 - rs.x;
  const lhX = 1 - lh.x;
  const rhX = 1 - rh.x;

  // Screen-space 3D field of view sizing at Z=0
  // Perspective camera standard: visible height ~ 2.2 units at z=3.2
  const viewHeight = 2.4;
  const viewWidth = viewHeight * cameraAspect;

  // 1. Shoulders in 3D world space
  const shoulderMidX = ((lsX + rsX) / 2 - 0.5) * viewWidth;
  const shoulderMidY = (0.5 - (ls.y + rs.y) / 2) * viewHeight;
  const shoulderWidthNorm = Math.hypot(lsX - rsX, ls.y - rs.y);

  // 2. Hips in 3D world space (fallback if occluded)
  const hasHips = (lh.visibility ?? 0.5) > 0.3 && (rh.visibility ?? 0.5) > 0.3;
  const hipMidX = hasHips ? ((lhX + rhX) / 2 - 0.5) * viewWidth : shoulderMidX;
  const hipMidY = hasHips ? (0.5 - (lh.y + rh.y) / 2) * viewHeight : shoulderMidY - 0.7;
  const torsoHeightNorm = Math.hypot(shoulderMidX - hipMidX, shoulderMidY - hipMidY);

  // 3. Roll angle (Z rotation) from shoulder tilt
  // Screen-left is rsX, Screen-right is lsX
  const rollAngle = Math.atan2(ls.y - rs.y, lsX - rsX);

  // 4. Yaw angle (Y rotation) estimated from depth difference between shoulders
  const depthDiff = (ls.z - rs.z) * 2.5;
  const yawAngle = Math.max(-0.6, Math.min(0.6, depthDiff));

  // 5. Pitch angle (X rotation) from torso forward/backward lean
  const pitchAngle = Math.max(-0.35, Math.min(0.35, ((ls.z + rs.z) / 2 - (lh.z + rh.z) / 2) * 1.5));

  // 6. Scale estimation: baseline shoulder width is ~0.26 in normalized video frame
  const baselineWidth = 0.28;
  const computedScale = Math.max(0.6, Math.min(1.7, (shoulderWidthNorm / baselineWidth) * 1.15));

  // Determine target placement based on garment category
  let posX = shoulderMidX;
  let posY = shoulderMidY;
  let posZ = 0.05; // Slightly in front of body

  if (category === 'trousers' || category === 'skirts') {
    // Center at hips
    posX = hipMidX;
    posY = hipMidY - 0.35 * computedScale;
  } else if (category === 'dresses') {
    // Center around upper torso
    posX = (shoulderMidX * 0.7 + hipMidX * 0.3);
    posY = shoulderMidY - 0.3 * computedScale;
  } else {
    // Jackets, Shirts, Tops
    posX = shoulderMidX;
    posY = shoulderMidY - 0.16 * computedScale;
  }

  // Flattened landmarks for overlay rendering
  const mappedLandmarks = landmarks.map((lm) => ({
    x: 1 - lm.x, // Mirrored
    y: lm.y,
    z: lm.z,
    visibility: lm.visibility ?? 0.8,
  }));

  return {
    position: { x: posX, y: posY, z: posZ },
    rotation: { x: pitchAngle * 0.4, y: yawAngle * 0.8, z: rollAngle },
    scale: computedScale,
    confidence: Number(shoulderConfidence.toFixed(2)),
    shoulderWidth: Number((shoulderWidthNorm * 100).toFixed(1)),
    torsoHeight: Number((torsoHeightNorm * 100).toFixed(1)),
    landmarks: mappedLandmarks,
  };
}
