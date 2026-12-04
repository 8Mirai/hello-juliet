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

export interface WorldJoint {
  x: number;
  y: number;
  z: number;
  visibility: number;
}

export interface BodyPoseJoints {
  leftShoulder: WorldJoint;  // MediaPipe 11 (screen-right in mirrored view)
  rightShoulder: WorldJoint; // MediaPipe 12 (screen-left in mirrored view)
  leftElbow: WorldJoint;     // MediaPipe 13 (screen-right in mirrored view)
  rightElbow: WorldJoint;    // MediaPipe 14 (screen-left in mirrored view)
  leftWrist: WorldJoint;     // MediaPipe 15
  rightWrist: WorldJoint;    // MediaPipe 16
  leftHip: WorldJoint;       // MediaPipe 23 (screen-right in mirrored view)
  rightHip: WorldJoint;      // MediaPipe 24 (screen-left in mirrored view)
  leftKnee: WorldJoint;      // MediaPipe 25
  rightKnee: WorldJoint;     // MediaPipe 26
  nose: WorldJoint;          // MediaPipe 0
}

export interface BodyPoseTransform {
  // World space positions for Three.js (mirrored for self-view)
  position: { x: number; y: number; z: number };
  rotation: { x: number; y: number; z: number };
  scale: number;
  confidence: number;
  shoulderWidth: number;
  torsoHeight: number;
  joints: BodyPoseJoints;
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
 * Calculates smoothed 3D transform for collar-pivoted garment positioning based on detected body landmarks.
 * Camera uses 36deg vertical FOV at z = 3.2; video is mirrored horizontally (-scale-x-100) and fitted with object-cover.
 */
export function extractBodyPoseTransform(
  result: PoseLandmarkerResult,
  cameraAspect: number,
  category: GarmentCategory = 'jackets',
  videoAspect?: number
): BodyPoseTransform | null {
  if (!result.landmarks || result.landmarks.length === 0) return null;

  const landmarks = result.landmarks[0];
  if (!landmarks || landmarks.length < 25) return null;

  const ls = landmarks[LANDMARK_INDICES.LEFT_SHOULDER];
  const rs = landmarks[LANDMARK_INDICES.RIGHT_SHOULDER];
  const le = landmarks[LANDMARK_INDICES.LEFT_ELBOW];
  const re = landmarks[LANDMARK_INDICES.RIGHT_ELBOW];
  const lw = landmarks[LANDMARK_INDICES.LEFT_WRIST];
  const rw = landmarks[LANDMARK_INDICES.RIGHT_WRIST];
  const lh = landmarks[LANDMARK_INDICES.LEFT_HIP];
  const rh = landmarks[LANDMARK_INDICES.RIGHT_HIP];
  const lk = landmarks[LANDMARK_INDICES.LEFT_KNEE];
  const rk = landmarks[LANDMARK_INDICES.RIGHT_KNEE];
  const nose = landmarks[LANDMARK_INDICES.NOSE];

  // Check shoulder visibility
  const shoulderConfidence = Math.min(ls.visibility ?? 0.8, rs.visibility ?? 0.8);
  if (shoulderConfidence < 0.3) return null;

  // Mirrored horizontal coords: screen-left is user's right shoulder (rs), screen-right is user's left shoulder (ls)
  const lsX = 1 - ls.x;
  const rsX = 1 - rs.x;

  // Exact Three.js PerspectiveCamera frustum at z = 0 (camera at z = 3.2, fov = 36 deg)
  const frustumHeight = 2 * 3.2 * Math.tan((36 * Math.PI) / 360); // ~2.0795
  const frustumWidth = frustumHeight * cameraAspect;

  // Account for CSS object-cover crop between raw webcam stream aspect and mirror viewport aspect
  const srcAspect = videoAspect && videoAspect > 0 ? videoAspect : cameraAspect;
  let coverWidth = frustumWidth;
  let coverHeight = frustumHeight;
  if (srcAspect > cameraAspect) {
    coverWidth = frustumHeight * srcAspect;
  } else {
    coverHeight = frustumWidth / srcAspect;
  }

  const toWorldX = (nx: number) => (nx - 0.5) * coverWidth;
  const toWorldY = (ny: number) => (0.5 - ny) * coverHeight;
  // MediaPipe z is negative toward the camera; Three.js +Z is toward the camera
  const toWorldZ = (nz: number) => -nz * coverWidth * 0.42;

  const toMirroredWorldJoint = (lm: { x: number; y: number; z: number; visibility?: number }): WorldJoint => ({
    x: toWorldX(1 - lm.x),
    y: toWorldY(lm.y),
    z: toWorldZ(lm.z),
    visibility: lm.visibility ?? 0.8,
  });

  // 1. Shoulders (landmarks 11 & 12) in 3D world space
  const leftShoulder = toMirroredWorldJoint(ls);
  const rightShoulder = toMirroredWorldJoint(rs);

  const shoulderMidX = (leftShoulder.x + rightShoulder.x) / 2;
  const shoulderMidY = (leftShoulder.y + rightShoulder.y) / 2;

  // 2D/3D Euclidean distance between shoulders 11 and 12 in world units
  const shoulderDist2D = Math.hypot(leftShoulder.x - rightShoulder.x, leftShoulder.y - rightShoulder.y);
  const shoulderDepthDelta = leftShoulder.z - rightShoulder.z;
  const shoulderDist3D = Math.hypot(shoulderDist2D, shoulderDepthDelta);

  // 2. Z-Roll rotation: Three.js +Y is up (opposite image Y) and +Z rotates counter-clockwise.
  const dx = lsX - rsX;
  const safeDx = Math.abs(dx) < 0.02 ? (dx >= 0 ? 0.02 : -0.02) : dx;
  const rawRoll = safeDx > 0 ? Math.atan2(rs.y - ls.y, safeDx) : 0;
  const rollAngle = Math.max(-0.75, Math.min(0.75, rawRoll));

  // Torso downward unit direction perpendicular to shoulder bar
  const downDirX = Math.sin(rollAngle);
  const downDirY = -Math.cos(rollAngle);

  // 3. Hips (landmarks 23 & 24) in 3D world space with anatomical fallback if cropped/occluded
  const hasLeftHip = (lh.visibility ?? 0.5) > 0.3;
  const hasRightHip = (rh.visibility ?? 0.5) > 0.3;
  const fallbackTorsoH = shoulderDist3D * 1.48;
  const shoulderVecX = leftShoulder.x - rightShoulder.x;
  const shoulderVecY = leftShoulder.y - rightShoulder.y;

  const leftHip: WorldJoint = hasLeftHip
    ? toMirroredWorldJoint(lh)
    : {
        x: shoulderMidX + shoulderVecX * 0.36 + downDirX * fallbackTorsoH,
        y: shoulderMidY + shoulderVecY * 0.36 + downDirY * fallbackTorsoH,
        z: leftShoulder.z * 0.7,
        visibility: 0.4,
      };
  const rightHip: WorldJoint = hasRightHip
    ? toMirroredWorldJoint(rh)
    : {
        x: shoulderMidX - shoulderVecX * 0.36 + downDirX * fallbackTorsoH,
        y: shoulderMidY - shoulderVecY * 0.36 + downDirY * fallbackTorsoH,
        z: rightShoulder.z * 0.7,
        visibility: 0.4,
      };

  const hipMidX = (leftHip.x + rightHip.x) / 2;
  const hipMidY = (leftHip.y + rightHip.y) / 2;
  const torsoHeightWorld = Math.max(0.35, Math.hypot(shoulderMidX - hipMidX, shoulderMidY - hipMidY));

  // 4. Elbows (landmarks 13 & 14) with natural downward arm fallback if cropped/occluded
  const armDrop = Math.max(torsoHeightWorld * 0.56, shoulderDist3D * 0.85);
  const leftElbow: WorldJoint =
    le && (le.visibility ?? 0) > 0.32
      ? toMirroredWorldJoint(le)
      : {
          x: leftShoulder.x + downDirX * armDrop + shoulderVecX * 0.16,
          y: leftShoulder.y + downDirY * armDrop + shoulderVecY * 0.16,
          z: leftShoulder.z,
          visibility: 0.35,
        };
  const rightElbow: WorldJoint =
    re && (re.visibility ?? 0) > 0.32
      ? toMirroredWorldJoint(re)
      : {
          x: rightShoulder.x + downDirX * armDrop - shoulderVecX * 0.16,
          y: rightShoulder.y + downDirY * armDrop - shoulderVecY * 0.16,
          z: rightShoulder.z,
          visibility: 0.35,
        };

  // Wrists (15, 16), Knees (25, 26), Nose (0)
  const leftWrist: WorldJoint =
    lw && (lw.visibility ?? 0) > 0.28
      ? toMirroredWorldJoint(lw)
      : {
          x: leftElbow.x + downDirX * armDrop * 0.85,
          y: leftElbow.y + downDirY * armDrop * 0.85,
          z: leftElbow.z,
          visibility: 0.2,
        };
  const rightWrist: WorldJoint =
    rw && (rw.visibility ?? 0) > 0.28
      ? toMirroredWorldJoint(rw)
      : {
          x: rightElbow.x + downDirX * armDrop * 0.85,
          y: rightElbow.y + downDirY * armDrop * 0.85,
          z: rightElbow.z,
          visibility: 0.2,
        };

  const legDrop = torsoHeightWorld * 0.88;
  const leftKnee: WorldJoint =
    lk && (lk.visibility ?? 0) > 0.28
      ? toMirroredWorldJoint(lk)
      : { x: leftHip.x, y: leftHip.y - legDrop, z: leftHip.z, visibility: 0.2 };
  const rightKnee: WorldJoint =
    rk && (rk.visibility ?? 0) > 0.28
      ? toMirroredWorldJoint(rk)
      : { x: rightHip.x, y: rightHip.y - legDrop, z: rightHip.z, visibility: 0.2 };

  const noseJoint: WorldJoint =
    nose && (nose.visibility ?? 0) > 0.3
      ? toMirroredWorldJoint(nose)
      : {
          x: shoulderMidX - downDirX * shoulderDist3D * 0.55,
          y: shoulderMidY - downDirY * shoulderDist3D * 0.55,
          z: (leftShoulder.z + rightShoulder.z) * 0.5 + 0.04,
          visibility: 0.3,
        };

  // 5. Y-Yaw rotation from depth difference (rightShoulder.z - leftShoulder.z)
  const yawAngle = Math.max(-0.75, Math.min(0.75, -(rs.z - ls.z) * 2.2));

  // 6. X-Pitch rotation from torso lean
  const pitchAngle =
    hasLeftHip && hasRightHip
      ? Math.max(-0.35, Math.min(0.35, ((ls.z + rs.z) / 2 - (lh.z + rh.z) / 2) * 1.4))
      : 0;

  // 7. Scale calibration: normalized garment shoulder width at scale=1 is ~0.68 world units
  const SHOULDER_CALIBRATION = 1 / 0.68;
  const computedScale = Math.max(0.45, Math.min(2.4, shoulderDist3D * SHOULDER_CALIBRATION));

  // 8. Collar & Neckline Lock: anchor top center DIRECTLY between landmarks 11 and 12 (zero downward drop)
  let posX = shoulderMidX;
  let posY = shoulderMidY;
  const posZ = 0.06;

  if (category === 'trousers' || category === 'skirts') {
    posX = hipMidX;
    posY = hipMidY;
  } else if (category === 'dresses') {
    posX = shoulderMidX;
    posY = shoulderMidY;
  }

  // Map normalized video landmarks into mirrored container [0..1] space for 2D skeleton overlay
  const scaleX = coverWidth / frustumWidth;
  const scaleY = coverHeight / frustumHeight;
  const mappedLandmarks = landmarks.map((lm) => ({
    x: 0.5 + (1 - lm.x - 0.5) * scaleX,
    y: 0.5 + (lm.y - 0.5) * scaleY,
    z: lm.z,
    visibility: lm.visibility ?? 0.8,
  }));

  return {
    position: { x: posX, y: posY, z: posZ },
    rotation: { x: pitchAngle * 0.4, y: yawAngle, z: rollAngle },
    scale: computedScale,
    confidence: Number(shoulderConfidence.toFixed(2)),
    shoulderWidth: Number((shoulderDist3D * 100).toFixed(1)),
    torsoHeight: Number((torsoHeightWorld * 100).toFixed(1)),
    joints: {
      leftShoulder,
      rightShoulder,
      leftElbow,
      rightElbow,
      leftWrist,
      rightWrist,
      leftHip,
      rightHip,
      leftKnee,
      rightKnee,
      nose: noseJoint,
    },
    landmarks: mappedLandmarks,
  };
}
