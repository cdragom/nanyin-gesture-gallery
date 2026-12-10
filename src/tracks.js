// Add tracks here and put their corresponding files in public/media.
export const tracks = [
  { instrument: '琵琶', latin: 'PIPA', title: '四时景', poster: 'poster-1.webp', audio: 'track-1.wav', accent: '#a5cea7', length: 11.633197 },
  { instrument: '三弦', latin: 'SANXIAN', title: '梅花操', poster: 'poster-2.webp', audio: 'track-2.wav', accent: '#c6b496', length: 11.540317 },
  { instrument: '二弦', latin: 'ERXIAN', title: '八骏马', poster: 'poster-3.webp', audio: 'track-3.wav', accent: '#e1aba3', length: 9.589841 },
  { instrument: '洞箫', latin: 'DONGXIAO', title: '百鸟归巢', poster: 'poster-4.webp', audio: 'track-4.wav', accent: '#a1bfcf', length: 11.911837 },
];
export const asset = (name) => `${import.meta.env.BASE_URL}media/${name}`;
