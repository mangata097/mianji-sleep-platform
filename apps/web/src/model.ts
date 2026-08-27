import type { LogPayload, Section } from './types';

export function emptyPayload(): LogPayload {
  return {
    sleep: {
      startTime: '', endTime: '', durationMin: '', score: '', percentile: '', starRating: '',
      deepMin: '', lightMin: '', remMin: '', deepRatio: '', lightRatio: '', remRatio: '', awakeCount: '',
      deepContinuity: '', breathingQuality: '', averageHeartRate: '', restingHeartRate: '', hrv: '', spo2: '', respiratoryRate: '',
      deepBlockCount: '', longestDeepBlockMin: '', longestDeepBlockRange: '', secondDeepBlockMin: '', secondDeepBlockRange: '',
      deepBlocksOver30: '', first4hDeepMin: '', first4hDeepRatio: ''
    },
    morning: { wakeMethod: '', refreshed: '', mental: '', dream: '' },
    daytime: {
      breakfast: '', breakfastSatiety: '', lunch: '', lunchSatiety: '', dinner: '', dinnerSatiety: '',
      waterMl: '', waterBeforeSleepMl: '', supplement: '', caffeine: '', teaPolyphenol: '', alcoholRatio: '',
      dedicatedExercise: '', exerciseType: '', activityCalories: '', exerciseMinutes: '', activeHours: '', steps: '', distanceKm: '', climbMeters: '',
      mood: '', stressAverage: '', napMinutes: '', daytimeSleepiness: '', specialEvents: ''
    },
    bedtime: { sleepiness: '', satiety: '', bedTime: '', lightsOffTime: '', latencyMin: '', environmentTags: [] },
    journal: { enabled: false, text: '' }
  };
}

export function mergePayload(base: LogPayload, patch: Partial<LogPayload>): LogPayload {
  return {
    sleep: { ...base.sleep, ...(patch.sleep || {}) },
    morning: { ...base.morning, ...(patch.morning || {}) },
    daytime: { ...base.daytime, ...(patch.daytime || {}) },
    bedtime: { ...base.bedtime, ...(patch.bedtime || {}) },
    journal: { ...base.journal, ...(patch.journal || {}) }
  };
}

export function fieldValue(section: Section, key: string) {
  const value = section[key];
  return Array.isArray(value) ? value.join(',') : String(value ?? '');
}

export const ratingOptions = ['1', '2', '3', '4', '5'];
export const waterOptions = ['0', '200', '400', '600', '800', '1000', '1200', '1500', '1800', '2000', '2500', '3000'];
export const beforeWaterOptions = ['0', '100', '200', '300', '400', '500', '750', '1000'];
export const napOptions = ['0', '10', '20', '30', '40', '45', '50', '60', '90', '120', '＞120'];

export const metricDefs: Array<[string, keyof LogPayload, string, string]> = [
  ['睡眠得分', 'sleep', 'score', '分'], ['睡眠时长', 'sleep', 'durationMin', 'min'], ['深睡比例', 'sleep', 'deepRatio', '%'],
  ['REM比例', 'sleep', 'remRatio', '%'], ['浅睡比例', 'sleep', 'lightRatio', '%'], ['清醒次数', 'sleep', 'awakeCount', '次'],
  ['深睡连续性', 'sleep', 'deepContinuity', '分'], ['呼吸质量', 'sleep', 'breathingQuality', '分'], ['静息心率', 'sleep', 'restingHeartRate', ''],
  ['HRV', 'sleep', 'hrv', 'ms'], ['压力均值', 'daytime', 'stressAverage', ''], ['入睡潜伏期', 'bedtime', 'latencyMin', 'min'],
  ['最长深睡块', 'sleep', 'longestDeepBlockMin', 'min'], ['前4h深睡比例', 'sleep', 'first4hDeepRatio', '%']
];
