import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Room, RoomEvent, createLocalAudioTrack, createLocalVideoTrack } from 'livekit-client';
import DashboardShell from '../components/DashboardShell';
import { createLiveRoom, endLiveRoom, getLiveRoomHostToken, getProfileSummary, removeLiveRoomParticipant, startLiveRoom, uploadVideoPost, uploadVideoFile } from '../api/dashboardApi';
import { clearUploadDraft, getUploadDraft, saveUploadDraft } from '../utils/uploadDraft';
import { API_BASE_URL } from '../config/api';
import LiveRoomChat from '../components/LiveRoomChat';

/* ---------------------------------------------------------------
   Iconography — thin, consistent 24px line system
--------------------------------------------------------------- */
const Icon = ({ path, className = 'h-5 w-5', fill = 'none' }) => (
  <svg
    viewBox="0 0 24 24"
    fill={fill}
    stroke="currentColor"
    strokeWidth="1.6"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    {path}
  </svg>
);

const VideoIcon = (p) => (
  <Icon
    {...p}
    path={
      <>
        <rect x="2.5" y="6" width="13" height="12" rx="3" />
        <path d="M15.5 11l5-3v8l-5-3z" />
      </>
    }
  />
);

const GalleryIcon = (p) => (
  <Icon
    {...p}
    path={
      <>
        <rect x="3" y="5" width="18" height="14" rx="3" />
        <circle cx="8.5" cy="10" r="1.6" />
        <path d="M4 17l5-4.5 4 3.5 2.5-2L20 17" />
      </>
    }
  />
);

const CloseIcon = (p) => <Icon {...p} path={<path d="M6 6l12 12M18 6L6 18" />} />;
const CheckIcon = (p) => <Icon {...p} path={<path d="M5 12.5l4.5 4.5L19 7.5" />} />;
const RetakeIcon = (p) => (
  <Icon
    {...p}
    path={
      <>
        <path d="M20 12a8 8 0 10-2.6 5.9" />
        <path d="M20 5.5V12h-6" />
      </>
    }
  />
);
const SparkIcon = (p) => (
  <Icon {...p} path={<path d="M12 3l1.7 5.1L19 9.8l-4.3 3.3L15.4 19 12 15.9 8.6 19l.7-5.9L5 9.8l5.3-1.7z" />} />
);
const UploadCloudIcon = (p) => (
  <Icon
    {...p}
    path={
      <>
        <path d="M6.5 17.5A4 4 0 017 9.6a5.5 5.5 0 0110.6 1.5A3.6 3.6 0 0117.5 17.5" />
        <path d="M12 12v8M9 14.5L12 11.6l3 2.9" />
      </>
    }
  />
);
const GlobeIcon = (p) => (
  <Icon
    {...p}
    path={
      <>
        <circle cx="12" cy="12" r="8.5" />
        <path d="M3.5 12h17M12 3.5c2.4 2.6 2.4 14.4 0 17M12 3.5c-2.4 2.6-2.4 14.4 0 17" />
      </>
    }
  />
);
const LockIcon = (p) => (
  <Icon
    {...p}
    path={
      <>
        <rect x="4.5" y="10" width="15" height="10" rx="2.5" />
        <path d="M8 10V7.5a4 4 0 018 0V10" />
      </>
    }
  />
);
const UsersIcon = (p) => (
  <Icon
    {...p}
    path={
      <>
        <circle cx="9" cy="8.5" r="3.2" />
        <path d="M3.5 19a5.5 5.5 0 0111 0" />
        <path d="M16 6.2a3.2 3.2 0 010 6M17.5 19a5.4 5.4 0 00-2-4.2" />
      </>
    }
  />
);
const ChevronIcon = (p) => <Icon {...p} path={<path d="M9 6l6 6-6 6" />} />;

const privacyOptions = [
  { key: 'public', label: 'Everyone', Glyph: GlobeIcon },
  { key: 'followers', label: 'Followers', Glyph: UsersIcon },
  { key: 'private', label: 'Only me', Glyph: LockIcon },
];

const suggestedTags = ['#comedy', '#standup', '#liveshow', '#backstage', '#fyp'];

const compressImageFile = (file) => new Promise((resolve, reject) => {
  const image = new Image();
  const sourceUrl = URL.createObjectURL(file);
  image.onload = () => {
    const maxDimension = 1440;
    const scale = Math.min(1, maxDimension / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => {
      URL.revokeObjectURL(sourceUrl);
      if (!blob) {
        reject(new Error('Unable to optimize image.'));
        return;
      }
      resolve(new File([blob], `optimized_${Date.now()}.jpg`, { type: 'image/jpeg' }));
    }, 'image/jpeg', 0.82);
  };
  image.onerror = () => {
    URL.revokeObjectURL(sourceUrl);
    reject(new Error('Unable to read image.'));
  };
  image.src = sourceUrl;
});

const guessMimeFromName = (name) => {
  const ext = String(name || '').split('.').pop()?.toLowerCase() || '';
  if (['jpg', 'jpeg', 'png', 'gif', 'webp', 'heic', 'heif', 'bmp'].includes(ext)) {
    return `image/${ext === 'jpg' ? 'jpeg' : ext}`;
  }
  if (['mp4', 'mov', 'webm', 'm4v', '3gp'].includes(ext)) {
    return ext === 'mov' ? 'video/quicktime' : `video/${ext}`;
  }
  return '';
};

const fileMimeType = (file) => file?.type || guessMimeFromName(file?.name);

function UploadPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const videoRef = useRef(null);
  const previewVideoRef = useRef(null);
  const captionRef = useRef(null);
  const fileInputRef = useRef(null);
  const canvasRef = useRef(null);
  const publishInFlightRef = useRef(false);
  const previewUrlRef = useRef('');
  const mediaFileRef = useRef(null);
  const recorderRef = useRef(null);
  const cameraRequestRef = useRef(0);
  const draftHydratedRef = useRef(false);

  const [activeTab, setActiveTab] = useState('video');
  const [screen, setScreen] = useState(searchParams.get('mode') === 'live' ? 'live' : 'camera');
  const [stream, setStream] = useState(null);
  const [cameraFacing, setCameraFacing] = useState('user');
  const [cameraLoading, setCameraLoading] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [recording, setRecording] = useState(false);
  const [previewUrl, setPreviewUrl] = useState('');
  const [previewType, setPreviewType] = useState('video');
  const [caption, setCaption] = useState('');
  const [status, setStatus] = useState('Ready to capture.');
  const [uploading, setUploading] = useState(false);

  const [elapsed, setElapsed] = useState(0);
  const [privacy, setPrivacy] = useState('public');
  const [allowComments, setAllowComments] = useState(true);
  const [draftReady, setDraftReady] = useState(false);
  const [draftMessage, setDraftMessage] = useState('');
  const [dragging, setDragging] = useState(false);
  const [progress, setProgress] = useState(0);
  const [comedian, setComedian] = useState(false);
  const [comedianProfile, setComedianProfile] = useState(null);
  const [liveStarting, setLiveStarting] = useState(false);
  const [liveRoomId, setLiveRoomId] = useState('');
  const [liveStarted, setLiveStarted] = useState(false);
  const [liveElapsed, setLiveElapsed] = useState(0);
  const [liveTitle, setLiveTitle] = useState('');
  const [liveDescription, setLiveDescription] = useState('');
  const [liveFormat, setLiveFormat] = useState('standup');
  const [liveVisibility, setLiveVisibility] = useState('public');
  const [liveDetailsOpen, setLiveDetailsOpen] = useState(false);
  const [livekitRoom, setLivekitRoom] = useState(null);
  const [liveViewerCount, setLiveViewerCount] = useState(0);
  const [liveConnectionQuality, setLiveConnectionQuality] = useState('unknown');
  const [liveMicEnabled, setLiveMicEnabled] = useState(true);
  const [liveCameraEnabled, setLiveCameraEnabled] = useState(true);
  const [liveNetworkStats, setLiveNetworkStats] = useState(null);
  const [liveStatsError, setLiveStatsError] = useState(false);
  const liveStatsPreviousRef = useRef(null);
  const [networkOnline, setNetworkOnline] = useState(() => typeof navigator === 'undefined' || navigator.onLine);
  const livekitUrl = import.meta.env.VITE_LIVEKIT_URL || 'ws://localhost:7880';
  const isLiveMode = searchParams.get('mode') === 'live';
  const draftUserId = (() => {
    try {
      const user = JSON.parse(sessionStorage.getItem('ochi_user') || 'null');
      return String(user?.id || user?.username || 'guest');
    } catch {
      return 'guest';
    }
  })();

  useEffect(() => {
    const token = sessionStorage.getItem('ochi_token') || localStorage.getItem('ochi_token');
    if (!token || document.hidden) return undefined;
    try {
      if (sessionStorage.getItem('ochi-health-pinged') === '1') return undefined;
      sessionStorage.setItem('ochi-health-pinged', '1');
      const base = API_BASE_URL.replace(/\/api\/?$/, '');
      fetch(`${base}/healthz`, { mode: 'no-cors', cache: 'no-store' }).catch(() => {});
    } catch {
      // Best-effort only.
    }
    return undefined;
  }, []);


  useEffect(() => {
    if (isLiveMode) return undefined;
    let active = true;
    getUploadDraft(draftUserId)
      .then((draft) => {
        if (!active || draftHydratedRef.current || !draft) return;
        setCaption(String(draft.caption || ''));
        setPrivacy(['public', 'followers', 'private'].includes(draft.privacy) ? draft.privacy : 'public');
        setAllowComments(draft.allowComments !== false);
        setPreviewUrl('');
        setPreviewType('video');
        setScreen('camera');
        if (draft.caption) setStatus('Draft details restored. No file is preselected.');
        if (fileInputRef.current) fileInputRef.current.value = '';
      })
      .catch((error) => {
        if (active) setStatus(error?.message || 'Unable to restore the saved draft.');
      })
      .finally(() => {
        if (active) {
          draftHydratedRef.current = true;
          setDraftReady(true);
        }
      });
    return () => { active = false; };
  }, [draftUserId, isLiveMode]);

  useEffect(() => {
    if (!draftReady || !draftHydratedRef.current || uploading || isLiveMode) return undefined;
    const timeoutId = window.setTimeout(async () => {
      try {
        if (!previewUrl && !caption.trim()) {
          await clearUploadDraft(draftUserId);
          setDraftMessage('');
          return;
        }
        const mediaBlob = previewUrl ? await fetch(previewUrl).then((response) => response.blob()) : null;
        await saveUploadDraft(draftUserId, { mediaBlob, previewType, caption, privacy, allowComments });
        setDraftMessage('Draft saved on this device. It will not be published until you post it.');
      } catch (error) {
        setDraftMessage(error?.message || 'Could not save your draft on this device.');
      }
    }, 500);
    return () => window.clearTimeout(timeoutId);
  }, [allowComments, caption, draftReady, draftUserId, isLiveMode, previewType, previewUrl, privacy, uploading]);

  /* Revoke preview object URLs when replaced or on unmount */
  useEffect(() => {
    previewUrlRef.current = previewUrl;
    return () => {
      if (previewUrlRef.current?.startsWith('blob:')) {
        URL.revokeObjectURL(previewUrlRef.current);
      }
    };
  }, [previewUrl]);

  useEffect(() => {
    const handleOnline = () => setNetworkOnline(true);
    const handleOffline = () => setNetworkOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    let sessionUser = null;
    try {
      sessionUser = JSON.parse(sessionStorage.getItem('ochi_user') || 'null');
    } catch {
      sessionUser = null;
    }

    getProfileSummary().then((profile) => {
      const user = profile.user || {};
      const accountType = user.accountType || sessionUser?.accountType || 'creator';
      const comedyProfile = user.comedyProfile || sessionUser?.comedyProfile || null;
      setComedian(accountType === 'comedian');
      setComedianProfile(comedyProfile);
    }).catch(() => {
      setComedian(sessionUser?.accountType === 'comedian');
      setComedianProfile(sessionUser?.comedyProfile || null);
    });
  }, []);

  useEffect(() => {
    if (searchParams.get('mode') === 'live') {
      setActiveTab('live');
      setScreen('live');
      setStatus(comedian ? 'Live setup ready.' : 'Complete comedian onboarding to unlock live setup.');
    }
  }, [comedian, searchParams]);

  useEffect(() => {
    if (!stream || !videoRef.current) return;
    videoRef.current.srcObject = stream;
    videoRef.current.play().catch(() => {});
  }, [stream]);

  useEffect(() => {
    if ((screen === 'camera' || screen === 'live') && activeTab !== 'gallery') {
      openCamera(activeTab === 'live' ? 'video' : activeTab);
    }
    return stopCamera;
  }, [screen, activeTab]);

  useEffect(() => {
    if (!liveStarted) {
      setLiveElapsed(0);
      setLiveNetworkStats(null);
      setLiveStatsError(false);
      liveStatsPreviousRef.current = null;
      return undefined;
    }
    const id = window.setInterval(() => setLiveElapsed((value) => value + 1), 1000);
    return () => window.clearInterval(id);
  }, [liveStarted]);

  useEffect(() => {
    if (!liveStarted || !livekitRoom) return undefined;
    const sampleStats = async () => {
      const publications = [
        ...livekitRoom.localParticipant.audioTrackPublications.values(),
        ...livekitRoom.localParticipant.videoTrackPublications.values(),
      ];
      const reports = await Promise.all(publications.map(async (publication) => {
        const stats = await publication.track?.getSenderStats?.();
        return Array.isArray(stats) ? stats : stats ? [stats] : [];
      }));
      const entries = reports.flat();
      if (!entries.length) return;
      const current = {
        timestamp: Math.max(...entries.map((entry) => Number(entry.timestamp || 0))),
        bytesSent: entries.reduce((sum, entry) => sum + Number(entry.bytesSent || 0), 0),
        packetsSent: entries.reduce((sum, entry) => sum + Number(entry.packetsSent || 0), 0),
        packetsLost: entries.reduce((sum, entry) => sum + Number(entry.packetsLost || 0), 0),
      };
      const previous = liveStatsPreviousRef.current;
      liveStatsPreviousRef.current = current;
      if (!previous || current.timestamp <= previous.timestamp) return;
      const intervalMs = current.timestamp - previous.timestamp;
      const bitrateKbps = Math.max(0, (current.bytesSent - previous.bytesSent) * 8 / intervalMs);
      const packetTotal = current.packetsSent + current.packetsLost;
      const packetLoss = packetTotal ? (current.packetsLost / packetTotal) * 100 : 0;
      setLiveNetworkStats({ bitrateKbps, packetLoss });
    };
    sampleStats().catch(() => {
      setLiveNetworkStats(null);
      setLiveStatsError(true);
    });
    const intervalId = window.setInterval(() => {
      sampleStats().catch(() => {
        setLiveNetworkStats(null);
        setLiveStatsError(true);
      });
    }, 2000);
    return () => window.clearInterval(intervalId);
  }, [liveStarted, livekitRoom]);

  useEffect(() => {
    const maxSeconds = Number(comedianProfile?.maxStreamMinutes || 5) * 60;
    if (!liveStarted || liveElapsed < maxSeconds) return undefined;
    endPreparedLive();
    return undefined;
  }, [liveStarted, liveElapsed, comedianProfile?.maxStreamMinutes]);

  useEffect(() => {
    if (!recording) {
      setElapsed(0);
      return undefined;
    }
    const id = window.setInterval(() => setElapsed((v) => v + 1), 1000);
    return () => window.clearInterval(id);
  }, [recording]);

  useEffect(() => {
    const el = captionRef.current;
    if (!el || isLiveMode) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 112)}px`;
  }, [caption, isLiveMode]);

  const stopCamera = () => {
    if (!stream) return;
    stream.getTracks().forEach((track) => track.stop());
    setStream(null);
  };

  const openCamera = async (mode, facing = cameraFacing) => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError(window.isSecureContext === false
        ? 'Camera needs a secure (HTTPS) connection. This page is being opened over plain HTTP — open it via localhost on this device, use an HTTPS tunnel, or use the gallery button to pick a video instead.'
        : 'Camera access is unavailable in this browser. Allow camera permission or use the gallery button to pick a video instead.');
      setStatus('Camera unavailable.');
      return;
    }

    const requestId = cameraRequestRef.current + 1;
    cameraRequestRef.current = requestId;
    setCameraLoading(true);
    setCameraError('');

    const wantsAudio = mode === 'video' || activeTab === 'live';
    const isPortraitMobile = typeof window !== 'undefined' && window.innerWidth < 768;
    const requests = [
      {
        video: {
          facingMode: { ideal: facing },
          width: { ideal: isPortraitMobile ? 720 : 1280 },
          height: { ideal: isPortraitMobile ? 1280 : 720 },
          aspectRatio: isPortraitMobile ? 9 / 16 : 16 / 9,
          frameRate: { ideal: 30 },
        },
        audio: wantsAudio,
      },
      {
        video: {
          facingMode: { ideal: facing },
          width: { ideal: isPortraitMobile ? 720 : 1280 },
          height: { ideal: isPortraitMobile ? 1280 : 720 },
          aspectRatio: isPortraitMobile ? 9 / 16 : 16 / 9,
        },
        audio: wantsAudio,
      },
      { video: { facingMode: { ideal: facing }, aspectRatio: isPortraitMobile ? 9 / 16 : 16 / 9 }, audio: wantsAudio },
      { video: true, audio: wantsAudio },
    ];

    try {
      let cameraStream = null;
      let lastError = null;
      for (const request of requests) {
        try {
          cameraStream = await navigator.mediaDevices.getUserMedia(request);
          break;
        } catch (error) {
          lastError = error;
          if (error?.name === 'NotAllowedError' || error?.name === 'NotFoundError' || error?.name === 'NotReadableError') break;
        }
      }

      if (!cameraStream) throw lastError || new Error('Camera request failed.');
      if (cameraRequestRef.current !== requestId) {
        cameraStream.getTracks().forEach((track) => track.stop());
        return;
      }
      setStream(cameraStream);
      setStatus(facing === 'user' ? 'Front camera ready.' : 'Back camera ready.');
    } catch (error) {
      const reason = error?.name === 'NotAllowedError'
        ? 'Camera and microphone permission was blocked. Allow both camera and microphone access in your browser settings, then try again.'
        : error?.name === 'NotFoundError'
          ? 'No camera was found on this device. Connect a camera and try again.'
          : error?.name === 'NotReadableError'
          ? 'Your camera or microphone is busy in another app or browser tab. Close it and try again.'
          : error?.name === 'OverconstrainedError'
            ? 'This camera does not support the requested quality. Try again with the default camera.'
            : 'We could not open the camera. Check your device camera and browser permissions.';
      setCameraError(reason);
      setStatus(reason);
    } finally {
      if (cameraRequestRef.current === requestId) setCameraLoading(false);
    }
  };

  const switchCamera = async () => {
    if (recording || cameraLoading) return;
    const nextFacing = cameraFacing === 'user' ? 'environment' : 'user';
    stopCamera();
    setCameraFacing(nextFacing);
    await openCamera(activeTab, nextFacing);
  };

  const openFilePicker = () => {
    const input = fileInputRef.current;
    if (!input) return;
    input.value = '';
    input.click();
  };

  const handleOption = (key) => {
    setActiveTab(key);
    if (key === 'gallery') {
      setScreen('gallery');
      openFilePicker();
      return;
    }
    setScreen('camera');
    setStatus('Ready to capture.');
  };

  const prepareLiveRoom = async () => {
    if (!liveTitle.trim()) {
      setStatus('Add a room title before going live.');
      return;
    }
    setLiveStarting(true);
    try {
      const result = await createLiveRoom({ title: liveTitle, description: liveDescription, format: liveFormat, visibility: liveVisibility });
      setLiveRoomId(result.room.id);
      setStatus('Room ready. Check your setup, then start live.');
    } catch (error) {
      setStatus(error?.response?.data?.message || 'Unable to prepare the live room. Please try signing in again.');
    } finally {
      setLiveStarting(false);
    }
  };

  const connectHostToLiveKit = async (roomId) => {
    const roomResponse = await getLiveRoomHostToken(roomId);
    const room = new Room({
      adaptiveStream: true,
      dynacast: true,
      videoCaptureDefaults: { resolution: { width: 1280, height: 720 } },
      audioCaptureDefaults: { autoGainControl: true, echoCancellation: true, noiseSuppression: true },
    });
    let audioTrack;
    let videoTrack;
    try {
      await room.connect(roomResponse.livekitUrl || livekitUrl, roomResponse.token);

      const syncViewerCount = () => setLiveViewerCount(room.remoteParticipants.size);
      room.on(RoomEvent.ParticipantConnected, syncViewerCount);
      room.on(RoomEvent.ParticipantDisconnected, syncViewerCount);
      room.on(RoomEvent.ConnectionQualityChanged, (quality, participant) => {
        if (participant === room.localParticipant) setLiveConnectionQuality(quality);
      });
      room.on(RoomEvent.Reconnecting, () => setLiveConnectionQuality('reconnecting'));
      room.on(RoomEvent.Reconnected, () => setLiveConnectionQuality(room.localParticipant.connectionQuality));
      room.on(RoomEvent.Disconnected, () => setLiveConnectionQuality('lost'));

      audioTrack = await createLocalAudioTrack({
        autoGainControl: true,
        echoCancellation: true,
        noiseSuppression: true,
      });
      videoTrack = await createLocalVideoTrack({
        facingMode: cameraFacing === 'user' ? 'user' : 'environment',
        resolution: { width: 1280, height: 720 },
      });

      await room.localParticipant.publishTrack(audioTrack);
      await room.localParticipant.publishTrack(videoTrack);
      setLiveMicEnabled(true);
      setLiveCameraEnabled(true);
      setLiveConnectionQuality(room.localParticipant.connectionQuality);
      syncViewerCount();
      setLivekitRoom(room);
      return room;
    } catch (error) {
      audioTrack?.stop();
      videoTrack?.stop();
      await room.disconnect();
      throw error;
    }
  };

  const startPreparedLive = async () => {
    if (!liveRoomId) return prepareLiveRoom();
    setLiveStarting(true);
    try {
      await startLiveRoom(liveRoomId);
      await connectHostToLiveKit(liveRoomId);
      setLiveStarted(true);
      setStatus('You are live. Your audience can join now.');
    } catch (error) {
      setStatus(error?.response?.data?.message || error?.message || 'Unable to start the live room.');
    } finally {
      setLiveStarting(false);
    }
  };

  const endPreparedLive = async () => {
    if (!liveRoomId) return;
    setLiveStarting(true);
    try {
      if (livekitRoom) {
        await livekitRoom.disconnect();
        setLivekitRoom(null);
      }
      setLiveViewerCount(0);
      setLiveConnectionQuality('unknown');
      const result = await endLiveRoom(liveRoomId);
      setLiveStarted(false);
      stopCamera();
      setStatus(`${result.message} ${result.durationMinutes} minute${result.durationMinutes === 1 ? '' : 's'} recorded.`);
    } catch (error) {
      setStatus(error?.response?.data?.message || 'Unable to end the live room.');
    } finally {
      setLiveStarting(false);
    }
  };

  const takePhoto = () => {
    if (!videoRef.current || !canvasRef.current) return;
    const video = videoRef.current;
    const canvas = canvasRef.current;
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const context = canvas.getContext('2d');
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
    mediaFileRef.current = null;
    setPreviewType('photo');
    setPreviewUrl(dataUrl);
    setScreen('preview');
    setStatus('Photo captured.');
    stopCamera();
  };

  const getRecordingMimeType = () => {
    const candidates = [
      'video/mp4',
      'video/mp4;codecs=avc1.42E01E',
      'video/webm;codecs=vp9',
      'video/webm;codecs=vp8',
      'video/webm',
      'video/ogg',
    ];
    for (const candidate of candidates) {
      if (MediaRecorder.isTypeSupported(candidate)) {
        return candidate;
      }
    }
    return '';
  };

  const startRecording = () => {
    if (!stream || !window.MediaRecorder) {
      setStatus('Recording not supported.');
      return;
    }

    const mimeType = getRecordingMimeType();
    const recorderOptions = { videoBitsPerSecond: 2_500_000, audioBitsPerSecond: 96_000 };
    if (mimeType) recorderOptions.mimeType = mimeType;
    const recorder = new MediaRecorder(stream, recorderOptions);
    const chunks = [];
    recorder.ondataavailable = (event) => {
      if (event.data.size) chunks.push(event.data);
    };
    recorder.onstop = () => {
      const recordedType = (recorder.mimeType || mimeType || 'video/webm').split(';')[0].trim().toLowerCase();
      const blob = new Blob(chunks, { type: recordedType || 'video/webm' });
      if (!blob.size) {
        setStatus('Recording was empty. Please try again.');
        stopCamera();
        return;
      }
      const ext = recordedType.includes('mp4') || recordedType.includes('quicktime') ? 'mp4' : 'webm';
      const file = new File([blob], `recording-${Date.now()}.${ext}`, { type: blob.type || `video/${ext}` });
      const url = URL.createObjectURL(blob);
      mediaFileRef.current = file;
      setPreviewUrl(url);
      setPreviewType('video');
      setScreen('preview');
      setStatus('Video recorded.');
      stopCamera();

      setTimeout(() => {
        const previewElement = previewVideoRef.current;
        if (previewElement) {
          previewElement.load();
          previewElement.play().catch(() => {});
        }
      }, 0);
    };
    recorder.start();
    recorderRef.current = recorder;
    setRecording(true);
    setStatus('Recording...');
  };

  const stopRecording = () => {
    recorderRef.current?.requestData();
    recorderRef.current?.stop();
    setRecording(false);
  };

  const handleFileChange = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const mime = fileMimeType(file);
      if (!mime.startsWith('image/') && !mime.startsWith('video/')) {
        setStatus('Choose an image or video file.');
        return;
      }
      const preparedFile = mime.startsWith('image/') && !/heic|heif/.test(mime) ? await compressImageFile(file) : file;
      const url = URL.createObjectURL(preparedFile);
      mediaFileRef.current = preparedFile;
      setPreviewUrl(url);
      setPreviewType(mime.startsWith('image/') ? 'photo' : 'video');
      setScreen('preview');
      setStatus('Selected from your device.');
    } catch (error) {
      setStatus(error?.message || 'We could not prepare that file. Please choose another one.');
    } finally {
      event.target.value = '';
    }
  };

  /* drag & drop reuses the exact same selection logic */
  const handleDrop = async (event) => {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer?.files?.[0];
    if (!file) return;
    try {
      const mime = fileMimeType(file);
      if (!mime.startsWith('image/') && !mime.startsWith('video/')) {
        setStatus('Choose an image or video file.');
        return;
      }
      const preparedFile = mime.startsWith('image/') && !/heic|heif/.test(mime) ? await compressImageFile(file) : file;
      const url = URL.createObjectURL(preparedFile);
      mediaFileRef.current = preparedFile;
      setPreviewUrl(url);
      setPreviewType(mime.startsWith('image/') ? 'photo' : 'video');
      setScreen('preview');
      setStatus('Selected from your device.');
    } catch (error) {
      setStatus(error?.message || 'We could not prepare that file. Please choose another one.');
    }
  };

  const uploadMediaWithRetry = async (form, onProgress, onStage) => {
    const logFailure = (error, attempt) => console.warn(`[upload] media upload failed (attempt ${attempt})`, {
      file: mediaFileRef.current ? {
        name: mediaFileRef.current.name,
        type: mediaFileRef.current.type,
        size: mediaFileRef.current.size,
      } : { previewType, previewSize: previewUrl?.length },
      uploadCode: error?.uploadCode || null,
      retryable: error?.retryable ?? null,
      error: error?.message,
      status: error?.response?.status,
      response: error?.response?.data,
    });
    // Deterministic failures (too large, unreadable/unsupported video,
    // server rejection) fail identically on retry — don't waste minutes
    // re-compressing. Only network drops and 5xx get retried, with backoff.
    const maxAttempts = 3;
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        return await uploadVideoFile(form, onProgress, onStage);
      } catch (error) {
        logFailure(error, attempt);
        const status = Number(error?.response?.status || 0);
        const retryable = error?.retryable === true || (!error?.response && !error?.uploadCode) || status >= 500;
        if (!retryable || attempt === maxAttempts) throw error;
        setStatus(attempt === 1 ? 'Connection dropped — retrying…' : 'Still retrying…');
        await new Promise((resolve) => setTimeout(resolve, 1200 * attempt));
      }
    }
    throw new Error('Upload failed.');
  };

  const handlePublish = async () => {
    if (publishInFlightRef.current || uploading) return;
    if (!previewUrl) {
      setStatus('Capture or select media first.');
      return;
    }

    publishInFlightRef.current = true;
    setUploading(true);
    setProgress(0);
    setStatus('Preparing your post...');

    try {
        let mediaUrlToSend = previewUrl;
        let thumbnailUrlToSend = previewType === 'video' ? '' : previewUrl;
        // Picked files upload directly so the original name and MIME type
        // (e.g. iPhone .mov, HEIC) reach the server. Camera recordings and
        // photos are blobs/data URLs, so they go through the blob path.
        if (mediaFileRef.current) {
          const form = new FormData();
          form.append('file', mediaFileRef.current);
          const uploadResp = await uploadMediaWithRetry(form, (event) => {
            if (event.total) setProgress(Math.round((event.loaded / event.total) * 100));
          }, (stage) => setStatus(stage === 'upload' ? 'Uploading media...' : stage === 'compress' ? 'Compressing video...' : 'Preparing media...'));
          mediaUrlToSend = uploadResp.mediaUrl || uploadResp.url || mediaUrlToSend;
          thumbnailUrlToSend = uploadResp.thumbnailUrl || (previewType === 'video' ? '' : uploadResp.mediaUrl || uploadResp.url || mediaUrlToSend);
        } else if (previewUrl.startsWith('blob:') || previewUrl.startsWith('data:')) {
          const blob = await (await fetch(previewUrl)).blob();
          const ext = (blob.type && blob.type.split('/')[1]) || 'webm';
          const file = new File([blob], `upload_${Date.now()}.${ext}`, { type: blob.type || 'video/webm' });
          const form = new FormData();
          form.append('file', file);
          const uploadResp = await uploadMediaWithRetry(form, (event) => {
            if (event.total) setProgress(Math.round((event.loaded / event.total) * 100));
          }, (stage) => setStatus(stage === 'upload' ? 'Uploading media...' : stage === 'compress' ? 'Compressing video...' : 'Preparing media...'));
          mediaUrlToSend = uploadResp.mediaUrl || uploadResp.url || mediaUrlToSend;
          thumbnailUrlToSend = uploadResp.thumbnailUrl || (previewType === 'video' ? '' : uploadResp.mediaUrl || uploadResp.url || mediaUrlToSend);
        }

        // Never publish a broken post: the media URL must be a real hosted
        // URL, not an empty value or a local blob/data URL.
        if (!mediaUrlToSend || mediaUrlToSend.startsWith('blob:') || mediaUrlToSend.startsWith('data:')) {
          throw new Error('The upload finished but did not return a media URL. Please try again.');
        }

        setProgress(100);
        setStatus('Publishing your post...');
        const publishResponse = await uploadVideoPost({
          title: caption || 'New clip',
          category: previewType === 'video' ? 'Video' : 'Photo',
          description: caption,
          mediaUrl: mediaUrlToSend,
          thumbnailUrl: thumbnailUrlToSend,
          visibility: privacy,
          allowComments,
          type: previewType,
        });
      setStatus('Posted successfully. Your post is on your stage.');
      setPreviewUrl('');
      mediaFileRef.current = null;
      setCaption('');
      clearUploadDraft(draftUserId).catch((error) => {
        setStatus(`Posted successfully, but this device could not clear the saved draft: ${error?.message || 'storage error'}`);
      });
      setScreen('camera');
      setActiveTab('video');
      const publishedPostId = publishResponse.upload?.id || publishResponse.upload?._id;
      navigate('/home', { state: publishedPostId ? { publishedPostId: String(publishedPostId) } : undefined });
    } catch (error) {
      console.error('[upload] publish failed', {
        file: mediaFileRef.current ? {
          name: mediaFileRef.current.name,
          type: mediaFileRef.current.type,
          size: mediaFileRef.current.size,
        } : null,
        previewType,
        error: error?.message,
        status: error?.response?.status,
        response: error?.response?.data,
      });
      setStatus(error?.userMessage || error?.response?.data?.message || "Couldn't upload. Tap to retry.");
    } finally {
      publishInFlightRef.current = false;
      setUploading(false);
      setProgress(0);
    }
  };

  const resetToCamera = () => {
    setPreviewUrl('');
    mediaFileRef.current = null;
    setCaption('');
    if (fileInputRef.current) fileInputRef.current.value = '';
    setScreen('gallery');
    setActiveTab('video');
    setStatus('Ready to capture.');
  };

  const stageLabel =
    screen === 'preview'
      ? 'Preview'
      : screen === 'live'
        ? 'Live'
        : `${activeTab === 'photo' ? 'Photo' : 'Video'} mode`;

  const mmss = `${String(Math.floor(elapsed / 60)).padStart(2, '0')}:${String(elapsed % 60).padStart(2, '0')}`;
  const stepIndex = screen === 'preview' ? 2 : 1;
  const canPost = Boolean(previewUrl) && !uploading;

  return (
    <DashboardShell title={comedian ? 'Comedian Studio' : 'Create'} subtitle={comedian ? 'Set up your next performance on Ochi Live.' : 'Capture or upload a moment, then review it before sharing.'}>
      <style>{`
        @keyframes up-fade-in { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
        @keyframes up-rise { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: none; } }
        @keyframes up-ring { 0% { transform: scale(1); opacity: .55; } 100% { transform: scale(1.55); opacity: 0; } }
        @keyframes up-bar { 0% { background-position: 0 0; } 100% { background-position: 32px 0; } }
        .up-stage-in { animation: up-fade-in .55s cubic-bezier(.22,.85,.24,1) both; }
        .up-rise { animation: up-rise .5s cubic-bezier(.22,.85,.24,1) both; }
        .up-d1 { animation-delay: .06s; } .up-d2 { animation-delay: .12s; } .up-d3 { animation-delay: .18s; }
        .up-ring { animation: up-ring 1.6s ease-out infinite; }
        .up-bar-stripes {
          background-image: linear-gradient(115deg, rgba(255,255,255,.28) 25%, transparent 25%, transparent 50%, rgba(255,255,255,.28) 50%, rgba(255,255,255,.28) 75%, transparent 75%);
          background-size: 32px 32px;
          animation: up-bar .9s linear infinite;
        }
        .up-scroll::-webkit-scrollbar { width: 6px; }
        .up-scroll::-webkit-scrollbar-thumb { background: rgba(255,255,255,.12); border-radius: 99px; }
        @media (max-width: 767px) {
          .up-mobile-stage { height: 36dvh; min-height: 200px; max-height: 40dvh; }
          .up-capture-stage { height: 36dvh; }
          .up-scroll {
            position: relative !important;
            inset: auto !important;
            left: auto !important;
            right: auto !important;
            bottom: auto !important;
            max-height: min(46dvh, 400px);
            margin-top: 8px;
            padding-top: 8px;
            border-radius: 18px 18px 0 0;
            border-color: rgba(255,255,255,0.12);
            background: rgba(15,23,42,0.96);
          }
          .up-mobile-stage {
            min-height: 180px;
            max-height: 42dvh;
          }
          .up-capture-stage {
            min-height: 0;
            max-height: none;
          }
          .up-capture-controls {
            position: absolute !important;
            inset: auto 0 0 !important;
            max-height: none !important;
            margin-top: 0 !important;
            border-radius: 0 !important;
            border-top-color: rgba(255,255,255,0.08);
            background: linear-gradient(to top, rgba(2,6,23,0.98), rgba(2,6,23,0.72), transparent) !important;
          }
        }
        @media (prefers-reduced-motion: reduce) {
          .up-stage-in, .up-rise, .up-ring, .up-bar-stripes { animation: none !important; }
        }
      `}</style>

      {isLiveMode ? (
      <div className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-[var(--ochi-bg)] text-[var(--ochi-text)]">
        {/* ambient depth */}
        <div className="pointer-events-none absolute inset-0 opacity-80">
          <div className="absolute -left-24 top-[-10%] h-72 w-72 rounded-full bg-[var(--ochi-accent-10)] blur-3xl" />
          <div className="absolute -right-24 bottom-[-10%] h-80 w-80 rounded-full bg-[var(--ochi-lime)]/[0.035] blur-3xl" />
        </div>

        {/* ---------------- Header ---------------- */}
        <header className="relative z-10 flex shrink-0 items-center gap-3 border-b border-white/[0.07] bg-[var(--ochi-bg)]/95 px-3 py-2 backdrop-blur-xl sm:gap-4 sm:px-6 sm:py-2.5">
          <button
            type="button"
            onClick={() => {
              stopCamera();
              navigate(-1);
            }}
            aria-label="Close upload"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/[0.08] bg-white/[0.035] text-slate-200 transition hover:bg-white/[0.08] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ochi-accent-light)]"
          >
            <CloseIcon />
          </button>

          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--ochi-accent-light)]">{comedian ? 'Comedian studio' : 'New post'}</p>
            <h1 className="truncate text-[17px] font-bold tracking-tight text-white sm:text-lg">{screen === 'live' ? 'Live room' : screen === 'preview' ? 'Edit and share' : 'Create'}</h1>
          </div>

          {/* step indicator — Capture → Details → Publish */}
          <nav aria-label="Progress" className="hidden items-center gap-2 md:flex">
            {['Capture', 'Details', 'Publish'].map((label, i) => {
              const n = i + 1;
              const done = n < stepIndex;
              const active = n === stepIndex;
              return (
                <span key={label} className="flex items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-[11px] font-medium tracking-wide transition-all duration-300 ${
                      active
                        ? 'border-[var(--ochi-accent-40)] bg-[var(--ochi-accent-15)] text-white'
                        : done
                          ? 'border-white/10 bg-white/5 text-slate-300'
                          : 'border-white/10 bg-transparent text-slate-500'
                    }`}
                  >
                    <span
                      className={`inline-flex h-4 w-4 items-center justify-center rounded-full text-[9px] font-bold ${
                        active ? 'bg-[var(--ochi-accent-hover)] text-[var(--ochi-on-accent)]' : done ? 'bg-white/15 text-white' : 'bg-white/10 text-slate-400'
                      }`}
                    >
                      {done ? <CheckIcon className="h-2.5 w-2.5" /> : n}
                    </span>
                    {label}
                  </span>
                  {n < 3 && <span className="h-px w-4 bg-white/10" />}
                </span>
              );
            })}
          </nav>

          <span className="hidden shrink-0 items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-[11px] font-medium tracking-wide text-slate-300 sm:inline-flex md:hidden">
            <span className={`h-1.5 w-1.5 rounded-full ${screen === 'preview' ? 'bg-emerald-400' : 'bg-[var(--ochi-accent-light)]'}`} />
            {stageLabel}
          </span>

          {screen === 'preview' ? (
            <button
              type="button"
              onClick={handlePublish}
              disabled={!canPost}
              className="inline-flex min-h-10 shrink-0 items-center gap-2 rounded-xl bg-[var(--ochi-accent-strong)] px-4 py-2 text-[13px] font-bold text-[var(--ochi-on-accent)] transition hover:bg-[var(--ochi-accent-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ochi-accent-light)] disabled:cursor-not-allowed disabled:bg-white/10 disabled:text-slate-500"
            >
              {uploading ? (
                <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/40 border-t-white" />
              ) : (
                <CheckIcon className="h-4 w-4" />
              )}
              {uploading ? 'Posting…' : 'Publish'}
            </button>
          ) : draftReady ? (
            <span className="hidden items-center gap-1.5 text-xs text-slate-500 sm:inline-flex">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              Drafts on
            </span>
          ) : null}
        </header>

        {/* upload progress rail */}
        <div className="relative z-10 h-0.5 w-full shrink-0 bg-white/5">
          <div
            className={`h-full rounded-r-full bg-[var(--ochi-accent)] transition-[width] duration-300 ease-out ${uploading ? 'up-bar-stripes' : ''}`}
            style={{ width: `${uploading ? progress : 0}%` }}
          />
        </div>

        {/* ---------------- Body ---------------- */}
        <main className="relative z-10 flex min-h-0 flex-1 flex-col lg:mx-auto lg:grid lg:w-full lg:max-w-[1320px] lg:grid-cols-[minmax(0,1fr)_400px] lg:grid-rows-[auto_minmax(0,1fr)] lg:items-center lg:gap-x-8 lg:gap-y-5 lg:p-6 xl:gap-x-10 xl:p-8">
          {/* Stage */}
          <section
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
            className={`up-mobile-stage ${screen !== 'preview' ? 'up-capture-stage' : ''} relative min-h-0 flex-1 overflow-hidden bg-[#050506] transition-colors lg:col-start-1 lg:row-start-2 lg:h-auto lg:aspect-[9/16] lg:max-h-[calc(100dvh-10rem)] lg:w-full lg:max-w-[480px] lg:shrink-0 lg:justify-self-center lg:rounded-[24px] lg:border lg:shadow-[0_24px_70px_rgba(0,0,0,0.35)] ${
              dragging ? 'lg:border-[var(--ochi-accent-light)] lg:ring-2 lg:ring-[var(--ochi-accent-30)]' : 'lg:border-white/10'
            }`}
          >
            {(screen === 'camera' || screen === 'live') && (
              <video key="cam" ref={videoRef} className={`up-stage-in h-full w-full object-cover ${cameraFacing === 'user' ? '-scale-x-100' : ''}`} muted playsInline autoPlay />
            )}

            {screen === 'preview' &&
              previewUrl &&
              (previewType === 'video' ? (
                <video
                  ref={previewVideoRef}
                  src={previewUrl}
                  controls
                  playsInline
                  className="up-stage-in h-full w-full object-cover"
                />
              ) : (
                <img key="pi" src={previewUrl} alt="Preview" className="up-stage-in h-full w-full object-cover" />
              ))}

            {screen === 'live' && (
              <div key="live" className="pointer-events-none absolute inset-0">
                <div className="absolute inset-x-0 top-0 flex items-center justify-between bg-gradient-to-b from-black/70 to-transparent px-4 pb-10 pt-4">
                  <span className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] ${liveStarted ? 'bg-[var(--ochi-accent-hover)] text-[var(--ochi-on-accent)]' : 'border border-white/15 bg-black/45 text-slate-200'}`}>
                    <span className={`h-1.5 w-1.5 rounded-full ${liveStarted ? 'animate-pulse bg-white' : 'bg-amber-300'}`} />
                    {liveStarted ? 'Live now' : cameraLoading ? 'Checking camera' : 'Preview'}
                  </span>
                  {liveStarted ? (
                    <div className="flex items-center gap-2">
                      <span className="rounded-full bg-black/50 px-3 py-1.5 text-xs font-semibold tabular-nums text-white">{Math.floor(liveElapsed / 60).toString().padStart(2, '0')}:{(liveElapsed % 60).toString().padStart(2, '0')} / {comedianProfile?.maxStreamMinutes || 5}:00</span>
                      <span className="rounded-full bg-black/50 px-3 py-1.5 text-xs font-semibold text-white">{liveViewerCount} watching</span>
                    </div>
                  ) : null}
                </div>
                {!stream && !cameraLoading ? (
                  <div className="absolute inset-0 flex items-center justify-center bg-slate-950/90 px-6 text-center">
                    <div className="max-w-sm">
                      <p className="text-sm font-semibold text-white">Camera preview unavailable</p>
                      <p className="mt-2 text-xs leading-5 text-slate-400">{cameraError || 'Allow camera access to continue.'}</p>
                      <button
                        type="button"
                        onClick={() => openCamera('video', cameraFacing)}
                        className="mt-4 rounded-full border border-white/15 bg-white/10 px-4 py-2 text-xs font-semibold text-white transition hover:bg-white/15"
                      >
                        Try camera again
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            )}

            {screen === 'gallery' && !previewUrl && (
              <div className="up-stage-in flex h-full w-full flex-col items-center justify-center gap-4 bg-[#101115] px-6 text-center">
                <button
                  type="button"
                  onClick={openFilePicker}
                  className="flex flex-col items-center gap-4 transition hover:opacity-90"
                >
                  <span
                    className={`inline-flex h-16 w-16 items-center justify-center rounded-3xl border border-dashed transition-all duration-300 ${
                      dragging ? 'scale-105 border-[var(--ochi-accent-light)] bg-[var(--ochi-accent-15)] text-white' : 'border-white/20 bg-white/5 text-slate-300'
                    }`}
                  >
                    <UploadCloudIcon className="h-7 w-7" />
                  </span>
                  <span className="space-y-1">
                    <span className="block text-sm font-semibold text-white">
                      {dragging ? 'Drop to upload' : 'Select a photo or video'}
                    </span>
                    <span className="block text-xs text-slate-400">Or drag and drop it here</span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => handleOption('video')}
                  className="inline-flex min-h-10 items-center gap-2 rounded-full border border-white/15 bg-white/5 px-4 text-xs font-semibold text-slate-200 transition hover:bg-white/10 hover:text-white"
                >
                  <VideoIcon className="h-4 w-4" />
                  Take a photo or video
                </button>
              </div>
            )}

            {/* drag overlay */}
            {dragging && screen !== 'gallery' && (
              <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm">
                <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-[var(--ochi-accent-light)] px-8 py-6 text-[var(--ochi-accent-light)]">
                  <UploadCloudIcon className="h-7 w-7" />
                  <p className="text-sm font-semibold">Drop your file to upload</p>
                </div>
              </div>
            )}

            {/* stage chrome */}
            <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between bg-gradient-to-b from-black/70 to-transparent px-4 py-3">
              <span className="rounded-full border border-white/10 bg-black/40 px-3 py-1 text-[11px] font-medium tracking-wide text-slate-100 backdrop-blur">
                {stageLabel}
              </span>
              {recording && (
                <span className="inline-flex items-center gap-2 rounded-full bg-[var(--ochi-accent-hover)] px-3 py-1 text-[11px] font-semibold tabular-nums tracking-wide text-[var(--ochi-on-accent)]">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" />
                  {mmss}
                </span>
              )}
            </div>
            {screen === 'camera' ? (
              <button
                type="button"
                onClick={switchCamera}
                disabled={recording || cameraLoading}
                aria-label={`Switch to ${cameraFacing === 'user' ? 'back' : 'front'} camera`}
                className="absolute right-4 top-3 z-10 inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-black/45 text-white backdrop-blur transition hover:bg-black/70 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <span className="text-lg" aria-hidden="true">↻</span>
              </button>
            ) : null}
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/60 to-transparent lg:hidden" />
          </section>

          {/* Controls / details */}
          <section className={`up-scroll ${screen !== 'preview' ? 'up-capture-controls' : ''} pointer-events-auto absolute inset-x-0 bottom-0 z-20 min-h-0 touch-manipulation overflow-y-auto overscroll-contain px-3 pb-[calc(.65rem+env(safe-area-inset-bottom))] pt-2 sm:px-6 lg:relative lg:inset-auto lg:col-start-2 lg:row-start-2 lg:max-h-[calc(100dvh-10rem)] lg:w-full lg:self-stretch lg:rounded-2xl lg:border lg:border-white/[0.07] lg:bg-[var(--ochi-surface)] lg:px-5 lg:py-5 lg:shadow-[var(--ochi-shadow-card)] ${liveStarted && screen === 'live' ? 'max-h-none bg-transparent' : `rounded-t-2xl border-t border-white/15 bg-[var(--ochi-bg)]/95 ${screen === 'live' ? 'max-h-[34dvh] sm:max-h-[42dvh]' : 'max-h-[44dvh]'}`} ${screen !== 'live' ? 'lg:bg-[var(--ochi-surface)]' : ''}`}>
            {/* contextual panel */}
            <div className="pointer-events-auto">
              {screen === 'preview' ? (
                <div key="p-preview" className="space-y-3">
                  {/* caption */}
                  <div className="up-rise rounded-[20px] border border-white/[0.07] bg-[var(--ochi-surface-raised)] p-3">
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <p className="text-sm font-bold text-white">Caption</p>
                        <p className="mt-1 max-w-sm text-xs leading-5 text-slate-500">
                          Add context or start a conversation.
                        </p>
                      </div>
                      <span className="rounded-lg border border-white/[0.08] bg-black/20 px-2.5 py-1 text-[10px] font-medium capitalize text-slate-400">
                        {previewType} post
                      </span>
                    </div>

                    <div className="relative mt-3">
                      <textarea
                        value={caption}
                        onChange={(e) => setCaption(e.target.value)}
                        rows={4}
                        maxLength={200}
                        placeholder="Write a caption..."
                        className="w-full min-h-24 resize-none rounded-xl border border-white/[0.08] bg-black/20 px-3.5 py-3 pb-8 text-[14px] font-semibold leading-6 text-white outline-none transition duration-200 placeholder:text-slate-500 focus:border-[var(--ochi-accent-40)] focus:ring-2 focus:ring-[var(--ochi-accent-20)]"
                      />
                      <span className="pointer-events-none absolute bottom-3 right-3 text-[10px] font-medium tabular-nums text-slate-500">
                        {caption.length}/200
                      </span>
                    </div>
                    <p className="mt-2 text-[11px] text-slate-500">Your caption and settings save as a draft on this device.</p>
                    {draftMessage ? <p className={`mt-1 text-xs ${draftMessage.startsWith('Draft saved') ? 'text-emerald-300' : 'text-amber-200'}`} role={draftMessage.startsWith('Draft saved') ? 'status' : 'alert'}>{draftMessage}</p> : null}

                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {suggestedTags.map((tag) => (
                        <button
                          key={tag}
                          type="button"
                          onClick={() =>
                            setCaption((c) =>
                              (c.includes(tag) ? c : `${c}${c && !c.endsWith(' ') ? ' ' : ''}${tag} `).slice(0, 200),
                            )
                          }
                          className="rounded-full border border-white/[0.08] bg-white/[0.03] px-3 py-1.5 text-[11px] font-bold text-slate-400 transition hover:border-[var(--ochi-accent-40)] hover:bg-[var(--ochi-accent-10)] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ochi-accent-light)]"
                        >
                          {tag}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* audience */}
                  <div className="up-rise up-d1 rounded-[20px] border border-white/[0.07] bg-[var(--ochi-surface-raised)] p-3">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-sm font-bold text-white">Audience</p>
                        <p className="mt-1 text-xs text-slate-500">Choose your audience and interactions.</p>
                      </div>
                    </div>
                    <div className="mt-3 grid grid-cols-3 gap-1 rounded-xl border border-white/[0.08] bg-black/20 p-1">
                      {privacyOptions.map((opt) => {
                        const active = privacy === opt.key;
                        const { Glyph } = opt;
                        return (
                          <button
                            key={opt.key}
                            type="button"
                            aria-pressed={active}
                            onClick={() => setPrivacy(opt.key)}
                            className={`flex min-h-[56px] flex-col items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-[11px] font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ochi-accent-light)] ${
                              active ? 'bg-[var(--ochi-accent-hover)] text-[var(--ochi-on-accent)]' : 'text-slate-400 hover:bg-white/5 hover:text-slate-200'
                            }`}
                          >
                            <Glyph className="h-4 w-4" />
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>

                    <label className="mt-3 flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-black/20 px-3.5 py-3">
                      <span>
                        <span className="block text-xs font-medium text-slate-200">Allow comments</span>
                        <span className="mt-0.5 block text-[10px] text-slate-500">Let viewers respond to this post.</span>
                      </span>
                      <span className="relative inline-flex">
                        <input
                          type="checkbox"
                          checked={allowComments}
                          onChange={(e) => setAllowComments(e.target.checked)}
                          className="peer sr-only"
                        />
                        <span className="h-6 w-11 rounded-full bg-white/10 transition-colors duration-300 peer-checked:bg-[var(--ochi-accent)] peer-focus-visible:ring-2 peer-focus-visible:ring-[var(--ochi-accent-light)]" />
                        <span className="pointer-events-none absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform duration-300 peer-checked:translate-x-5" />
                      </span>
                    </label>
                  </div>

                  {/* actions */}
                  <div className="up-rise up-d2 flex items-center justify-between gap-3 border-t border-white/[0.07] pt-3">
                    <p className="text-[11px] leading-5 text-slate-500">Ready to share when you are.</p>
                    <button
                      type="button"
                      onClick={resetToCamera}
                      className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3.5 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/30"
                    >
                      <RetakeIcon className="h-4 w-4" />
                      Replace media
                    </button>
                  </div>
                </div>
              ) : screen === 'live' ? (
                <>
                <div key="p-live" className={`up-rise rounded-[22px] border border-white/[0.07] bg-[var(--ochi-surface-raised)] p-3 ${liveStarted ? 'hidden' : 'space-y-3'}`}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-white">Live room setup</p>
                      <p className="mt-1 text-xs leading-relaxed text-slate-400">
                        {liveStarted ? 'Your audience can join now.' : comedian ? 'Name your room, then start when you are ready.' : 'Complete comedian onboarding before starting a live room.'}
                      </p>
                    </div>
                    {comedian ? (
                      <button
                        type="button"
                        onClick={() => setLiveDetailsOpen((open) => !open)}
                        className="shrink-0 rounded-full border border-white/10 bg-white/5 px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-300 transition hover:bg-white/10 hover:text-white"
                      >
                        {liveDetailsOpen ? 'Less' : 'More settings'}
                      </button>
                    ) : null}
                  </div>
                  {!comedian ? (
                    <button type="button" onClick={() => navigate('/profile')} className="inline-flex w-full items-center justify-center rounded-xl border border-amber-400/30 bg-amber-400/10 px-4 py-3 text-sm font-semibold text-amber-100 hover:bg-amber-400/15">
                      Open comedian onboarding
                    </button>
                  ) : null}
                  {comedian ? (
                    <>
                  {!liveStarted ? <div className="grid grid-cols-2 gap-2 rounded-xl border border-amber-400/20 bg-amber-400/10 p-3 text-xs text-amber-100">
                    <div><p className="uppercase tracking-[0.16em] text-amber-200/70">Rookie limit</p><p className="mt-1 font-semibold">{comedianProfile?.maxStreamMinutes || 5} min max</p></div>
                    <div><p className="uppercase tracking-[0.16em] text-amber-200/70">This month</p><p className="mt-1 font-semibold">Up to {comedianProfile?.monthlyStreamLimit || 4} streams</p></div>
                  </div> : null}
                  {!liveStarted ? <label className="block text-xs font-medium uppercase tracking-[0.16em] text-slate-500">
                    Room title
                    <input autoFocus={false} value={liveTitle} onChange={(event) => { setLiveTitle(event.target.value); setLiveRoomId(''); }} maxLength={80} placeholder="Late-night crowd work" className="mt-1.5 w-full rounded-xl border border-white/10 bg-slate-950 px-3 py-2.5 text-sm normal-case tracking-normal text-white outline-none placeholder:text-slate-600 focus:border-[var(--ochi-accent-light)]" />
                  </label> : null}
                  {liveDetailsOpen ? (
                    <div className="space-y-3 rounded-xl border border-white/10 bg-slate-950/45 p-3">
                      <label className="block text-xs font-medium uppercase tracking-[0.16em] text-slate-500">
                        Description
                        <textarea value={liveDescription} onChange={(event) => setLiveDescription(event.target.value)} maxLength={280} rows={2} placeholder="Tell people what kind of room this is." className="mt-1.5 w-full resize-none rounded-lg border border-white/10 bg-slate-950 px-3 py-2.5 text-sm normal-case tracking-normal text-white outline-none placeholder:text-slate-600 focus:border-[var(--ochi-accent-light)]" />
                      </label>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <label className="block text-xs font-medium uppercase tracking-[0.16em] text-slate-500">Format<select value={liveFormat} onChange={(event) => setLiveFormat(event.target.value)} className="mt-1.5 w-full rounded-lg border border-white/10 bg-slate-950 px-3 py-2.5 text-sm normal-case tracking-normal text-white outline-none"><option value="standup">Stand-up</option><option value="sketch">Sketch</option><option value="storytelling">Storytelling</option><option value="crowd-work">Crowd work</option><option value="open-mic">Open mic</option></select></label>
                        <label className="block text-xs font-medium uppercase tracking-[0.16em] text-slate-500">Audience<select value={liveVisibility} onChange={(event) => setLiveVisibility(event.target.value)} className="mt-1.5 w-full rounded-lg border border-white/10 bg-slate-950 px-3 py-2.5 text-sm normal-case tracking-normal text-white outline-none"><option value="public">Everyone</option><option value="followers">Followers</option><option value="private">Only me</option></select></label>
                      </div>
                      <p className="border-t border-amber-200/10 pt-2 text-xs leading-relaxed text-amber-100/80">Ticketed shows are unavailable at Level 1. Your shows must be free.</p>
                    </div>
                  ) : null}
                  {!liveStarted ? <ul className="space-y-2">
                    {[
                      { label: 'Camera', ready: Boolean(stream), pending: cameraLoading },
                      { label: 'Microphone', ready: Boolean(stream?.getAudioTracks?.().length), pending: cameraLoading },
                      { label: 'Browser network', ready: networkOnline, pending: false },
                    ].map((item, i) => (
                      <li
                        key={item.label}
                        className={`up-rise up-d${i + 1} flex items-center justify-between rounded-xl border border-white/10 bg-slate-950/60 px-3.5 py-2.5 text-sm text-slate-300`}
                      >
                        {item.label}
                        <span className={`inline-flex items-center gap-1.5 text-[11px] font-medium ${item.pending ? 'text-amber-300' : item.ready ? 'text-emerald-300' : 'text-[var(--ochi-accent-light)]'}`}>
                          <span className={`h-1.5 w-1.5 rounded-full ${item.pending ? 'animate-pulse bg-amber-400' : item.ready ? 'bg-emerald-400' : 'bg-[var(--ochi-accent-light)]'}`} />
                          {item.pending ? 'Checking' : item.label === 'Browser network' ? (item.ready ? 'Online' : 'Offline') : item.ready ? 'Ready' : 'Required'}
                        </span>
                      </li>
                    ))}
                    <li className="flex items-center justify-between rounded-xl border border-white/10 bg-slate-950/60 px-3.5 py-2.5 text-sm text-slate-300">
                          Live streaming can connect once the room starts.
                          <span className="text-[11px] font-medium text-slate-500">Not measured yet</span>
                    </li>
                  </ul> : null}
                  {!liveStarted ? (
                    <button type="button" disabled={liveStarting || !stream || !networkOnline || !liveTitle.trim()} onClick={startPreparedLive} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--ochi-accent-strong)] px-5 py-3.5 text-sm font-semibold text-[var(--ochi-on-accent)] transition hover:bg-[var(--ochi-accent-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ochi-accent-light)] disabled:cursor-not-allowed disabled:opacity-50">
                      <span className="h-2 w-2 animate-pulse rounded-full bg-white" />
                      {liveStarting ? (liveRoomId ? 'Starting room...' : 'Preparing room...') : liveRoomId ? 'Start live room' : 'Prepare live room'}
                    </button>
                  ) : null}
                    </>
                  ) : null}
                </div>
                {liveStarted ? (
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 gap-2 rounded-2xl border border-white/10 bg-slate-950/60 p-3 text-xs">
                      <div><p className="text-slate-500">Stream connection</p><p className={`mt-1 font-semibold capitalize ${['excellent', 'good'].includes(liveConnectionQuality) ? 'text-emerald-300' : liveConnectionQuality === 'poor' || liveConnectionQuality === 'lost' ? 'text-amber-300' : 'text-slate-300'}`}>{liveConnectionQuality}</p></div>
                      <div><p className="text-slate-500">Browser network</p><p className={`mt-1 font-semibold ${networkOnline ? 'text-emerald-300' : 'text-[var(--ochi-accent-light)]'}`}>{networkOnline ? 'Online' : 'Offline'}</p></div>
                      <div><p className="text-slate-500">Outbound bitrate</p><p className="mt-1 font-semibold text-slate-200">{liveNetworkStats ? `${Math.round(liveNetworkStats.bitrateKbps)} kbps` : liveStatsError ? 'Unavailable' : 'Measuring…'}</p></div>
                      <div><p className="text-slate-500">Reported packet loss</p><p className="mt-1 font-semibold text-slate-200">{liveNetworkStats ? `${liveNetworkStats.packetLoss.toFixed(1)}%` : liveStatsError ? 'Unavailable' : 'Measuring…'}</p></div>
                    </div>
                    <div className="pointer-events-auto mx-auto flex w-full max-w-md items-center justify-between gap-3 rounded-2xl border border-white/15 bg-slate-950/80 p-2.5 shadow-[0_18px_50px_rgba(2,6,23,0.5)] backdrop-blur-xl lg:mx-0 lg:max-w-none">
                      <div className="flex min-w-0 items-center gap-2.5 px-2">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--ochi-accent-15)] text-[var(--ochi-accent-light)]">
                          <UsersIcon className="h-4 w-4" />
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-white">{liveViewerCount} watching now</p>
                          <p className="truncate text-[10px] text-slate-400">{liveTitle || 'Your live room'}</p>
                        </div>
                      </div>
                      <div className="flex shrink-0 flex-wrap gap-2">
                        <button type="button" onClick={async () => {
                          try {
                            await livekitRoom?.localParticipant.setMicrophoneEnabled(!liveMicEnabled);
                            setLiveMicEnabled((enabled) => !enabled);
                          } catch (error) {
                            setStatus(error?.message || 'Unable to change microphone state.');
                          }
                        }} className="whitespace-nowrap rounded-xl border border-white/10 px-3 py-2 text-[10px] font-semibold text-white hover:bg-white/10 sm:text-xs">{liveMicEnabled ? 'Mute mic' : 'Unmute mic'}</button>
                        <button type="button" onClick={async () => {
                          try {
                            await livekitRoom?.localParticipant.setCameraEnabled(!liveCameraEnabled);
                            setLiveCameraEnabled((enabled) => !enabled);
                          } catch (error) {
                            setStatus(error?.message || 'Unable to change camera state.');
                          }
                        }} className="whitespace-nowrap rounded-xl border border-white/10 px-3 py-2 text-[10px] font-semibold text-white hover:bg-white/10 sm:text-xs">{liveCameraEnabled ? 'Turn camera off' : 'Turn camera on'}</button>
                        <button type="button" disabled={liveStarting} onClick={endPreparedLive} className="whitespace-nowrap rounded-xl bg-[var(--ochi-accent-strong)] px-3.5 py-2.5 text-[10px] font-bold text-[var(--ochi-on-accent)] transition hover:bg-[var(--ochi-accent-hover)] disabled:cursor-not-allowed disabled:opacity-60 sm:text-xs">
                          {liveStarting ? 'Ending...' : 'End live'}
                        </button>
                      </div>
                    </div>
                    <LiveRoomChat room={livekitRoom} onRemoveParticipant={(identity) => removeLiveRoomParticipant(liveRoomId, identity)} />
                  </div>
                ) : null}
                </>
              ) : screen === 'gallery' ? (
                <div key="p-gallery" className="up-rise space-y-4 rounded-[22px] border border-white/[0.07] bg-[var(--ochi-surface-raised)] p-3">
                  <div>
                    <p className="text-base font-semibold text-white">Bring your moment to the stage</p>
                    <p className="mt-1.5 text-sm leading-relaxed text-slate-400">Choose a photo or video from your device, or drop it on the preview.</p>
                  </div>
                  <button
                    type="button"
                    onClick={openFilePicker}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-5 py-3.5 text-sm font-semibold text-white transition hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/30"
                  >
                    <UploadCloudIcon className="h-4 w-4" />
                    Browse files
                  </button>
                  <ul className="space-y-1.5 text-[12px] leading-relaxed text-slate-500">
                    <li className="flex items-center gap-2">
                      <ChevronIcon className="h-3 w-3 text-slate-600" /> Vertical 9:16 performs best
                    </li>
                    <li className="flex items-center gap-2">
                      <ChevronIcon className="h-3 w-3 text-slate-600" /> 1080p or higher recommended
                    </li>
                  </ul>
                </div>
              ) : (
                <div key="p-camera" className="up-rise rounded-t-[22px] border border-white/[0.07] bg-[var(--ochi-surface-raised)] px-4 py-3 sm:rounded-[22px] sm:p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-white">
                        {activeTab === 'photo' ? 'Capture a photo' : recording ? 'You’re recording' : 'Capture a video'}
                      </p>
                      <p className="mt-1.5 text-sm leading-relaxed text-slate-400">
                        {activeTab === 'photo'
                          ? 'Frame the moment, then tap the shutter.'
                          : recording
                            ? 'Tap the center button when you’re ready to review.'
                            : 'Keep it natural. You can review before sharing.'}
                      </p>
                    </div>
                    <span className="mt-0.5 inline-flex shrink-0 items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[10px] font-medium uppercase tracking-[0.2em] text-slate-400">
                      <SparkIcon className="h-3 w-3" />
                      HD
                    </span>
                  </div>

                  <div className="mt-3 flex items-center justify-center gap-4">
                    <button
                      type="button"
                      onClick={() => handleOption('gallery')}
                      aria-label="Open gallery"
                      className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-slate-300 transition hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/30"
                    >
                      <GalleryIcon className="h-5 w-5" />
                    </button>

                    <button
                      type="button"
                      aria-label={activeTab === 'photo' ? 'Take photo' : recording ? 'Stop recording' : 'Start recording'}
                      onClick={activeTab === 'photo' ? takePhoto : recording ? stopRecording : startRecording}
                      className="group relative inline-flex h-16 w-16 items-center justify-center rounded-full border-2 border-white/90 bg-white/5 shadow-[0_8px_32px_rgba(0,0,0,0.35)] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ochi-accent-light)]"
                    >
                      {recording && <span className="up-ring absolute inset-0 rounded-full border-2 border-[var(--ochi-accent-light)]" />}
                      <span className="absolute inset-1 rounded-full bg-white shadow-2xl shadow-black/40 transition-transform duration-150 group-active:scale-95" />
                      <span
                        className={`relative transition-all duration-300 ${
                          recording ? 'h-5 w-5 rounded-[6px] bg-[var(--ochi-accent-strong)]' : 'h-12 w-12 rounded-full bg-[var(--ochi-accent-strong)]'
                        }`}
                      />
                    </button>

                    <button
                      type="button"
                      onClick={() => handleOption(activeTab === 'photo' ? 'video' : 'photo')}
                      aria-label="Switch capture mode"
                      className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-slate-300 transition hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/30"
                    >
                      <RetakeIcon className="h-5 w-5" />
                    </button>
                  </div>

                  {recording && (
                    <p className="mt-4 text-center text-[11px] font-semibold tabular-nums tracking-[0.2em] text-[var(--ochi-accent-light)]">{mmss}</p>
                  )}
                </div>
              )}
            </div>

            {status && (
              <p className="mt-4 text-center text-[11px] font-medium tracking-wide text-slate-500" role="status">{status}</p>
            )}
          </section>
        </main>
      </div>
      ) : (
      <div className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-black text-white">
        {/* progress rail */}
        <div className="pointer-events-none absolute inset-x-0 top-0 z-30 h-0.5 bg-white/10">
          <div
            className={`h-full bg-[var(--ochi-accent)] transition-[width] duration-300 ease-out ${uploading ? 'up-bar-stripes' : ''}`}
            style={{ width: `${uploading ? progress : 0}%` }}
          />
        </div>

        {/* media stage */}
        <div
          className="relative min-h-0 flex-1"
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
        >
          {screen === 'camera' ? (
            <video
              key="cam"
              ref={videoRef}
              className={`absolute inset-0 h-full w-full object-cover ${cameraFacing === 'user' ? '-scale-x-100' : ''}`}
              muted
              playsInline
              autoPlay
            />
          ) : previewUrl ? (
            previewType === 'video' ? (
              <video ref={previewVideoRef} src={previewUrl} controls playsInline className="absolute inset-0 h-full w-full bg-black object-contain" />
            ) : (
              <img src={previewUrl} alt="Preview" className="absolute inset-0 h-full w-full bg-black object-contain" />
            )
          ) : null}

          {/* close */}
          <button
            type="button"
            onClick={() => {
              stopCamera();
              navigate(-1);
            }}
            aria-label="Close camera"
            className="absolute left-3 top-3 z-30 inline-flex h-10 w-10 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur transition hover:bg-black/70"
          >
            <CloseIcon />
          </button>

          {/* photo / video mode toggle */}
          {screen === 'camera' ? (
            <div className="absolute left-1/2 top-3 z-30 flex -translate-x-1/2 items-center gap-1 rounded-full border border-white/15 bg-black/45 p-1 backdrop-blur">
              {['photo', 'video'].map((mode) => {
                const active = activeTab === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => handleOption(mode)}
                    className={`rounded-full px-4 py-1.5 text-xs font-bold capitalize transition ${active ? 'bg-[var(--ochi-accent-strong)] text-[var(--ochi-on-accent)]' : 'text-white/80 hover:text-white'}`}
                  >
                    {mode === 'photo' ? 'Photo' : 'Video'}
                  </button>
                );
              })}
            </div>
          ) : null}

          {/* recording pill */}
          {screen === 'camera' && recording ? (
            <div className="absolute left-1/2 top-16 z-30 flex -translate-x-1/2 items-center gap-2 rounded-full bg-black/55 px-3.5 py-1.5 text-xs font-bold tabular-nums text-white backdrop-blur">
              <span className="h-2 w-2 animate-pulse rounded-full bg-red-500" />
              {mmss}
            </div>
          ) : null}

          {/* camera unavailable / permission states */}
          {screen === 'camera' && !stream && !cameraLoading ? (
            <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/85 px-6 text-center">
              <div className="max-w-xs">
                <p className="text-base font-bold text-white">Camera unavailable</p>
                <p className="mt-2 text-sm leading-6 text-white/70">{cameraError || 'Allow camera access to take photos and videos.'}</p>
                <div className="mt-5 flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={() => openCamera(activeTab, cameraFacing)}
                    className="rounded-full bg-white px-5 py-2.5 text-sm font-bold text-black transition hover:bg-white/90"
                  >
                    Try camera again
                  </button>
                  <button
                    type="button"
                    onClick={openFilePicker}
                    className="rounded-full border border-white/25 bg-white/10 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-white/20"
                  >
                    Choose from gallery
                  </button>
                </div>
              </div>
            </div>
          ) : null}
          {screen === 'camera' && cameraLoading ? (
            <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/60">
              <span className="h-8 w-8 animate-spin rounded-full border-2 border-white/25 border-t-white" />
            </div>
          ) : null}

          {/* camera controls */}
          {screen === 'camera' ? (
            <div className="absolute inset-x-0 bottom-0 z-30 bg-gradient-to-t from-black/85 via-black/40 to-transparent px-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-10">
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={openFilePicker}
                  aria-label="Choose from gallery"
                  className="flex h-12 w-12 items-center justify-center overflow-hidden rounded-2xl border border-white/25 bg-black/50 text-white backdrop-blur transition hover:bg-black/70 active:scale-95"
                >
                  {previewUrl ? (
                    <img src={previewUrl} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <GalleryIcon className="h-5 w-5" />
                  )}
                </button>

                <button
                  type="button"
                  aria-label={activeTab === 'photo' ? 'Take photo' : recording ? 'Stop recording' : 'Start recording'}
                  onClick={activeTab === 'photo' ? takePhoto : recording ? stopRecording : startRecording}
                  disabled={!stream || cameraLoading}
                  className="group relative flex h-[72px] w-[72px] items-center justify-center rounded-full border-[3px] border-white shadow-[0_8px_30px_rgba(0,0,0,0.5)] transition active:scale-95 disabled:opacity-40"
                >
                  {recording && <span className="up-ring absolute inset-0 rounded-full border-2 border-white/70" />}
                  <span className="absolute inset-[5px] rounded-full bg-white transition-transform duration-150 group-active:scale-95" />
                  <span
                    className={`relative transition-all duration-300 ${
                      recording ? 'h-6 w-6 rounded-[8px] bg-red-500' : 'h-11 w-11 rounded-full bg-white'
                    }`}
                  />
                </button>

                <button
                  type="button"
                  onClick={switchCamera}
                  disabled={recording || cameraLoading || !stream}
                  aria-label={`Switch to ${cameraFacing === 'user' ? 'back' : 'front'} camera`}
                  className="flex h-12 w-12 items-center justify-center rounded-full border border-white/25 bg-black/50 text-white backdrop-blur transition hover:bg-black/70 active:scale-95 disabled:opacity-40"
                >
                  <RetakeIcon className="h-5 w-5" />
                </button>
              </div>
              {status && !uploading ? (
                <p className="mt-3 text-center text-[11px] font-medium text-white/60" role="status">{status}</p>
              ) : null}
            </div>
          ) : null}

          {/* preview controls */}
          {screen === 'preview' && previewUrl ? (
            <>
              <button
                type="button"
                onClick={() => {
                  setPreviewUrl('');
                  mediaFileRef.current = null;
                  if (fileInputRef.current) fileInputRef.current.value = '';
                  setScreen('camera');
                }}
                aria-label="Retake or choose different media"
                className="absolute left-3 top-3 z-30 inline-flex h-10 items-center gap-2 rounded-full bg-black/55 px-4 text-sm font-bold text-white backdrop-blur transition hover:bg-black/75"
              >
                <RetakeIcon className="h-4 w-4" />
                Retake
              </button>

              <div className="absolute inset-x-0 bottom-0 z-30 bg-gradient-to-t from-black/90 via-black/55 to-transparent px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-12">
                <div className="rounded-[24px] border border-white/10 bg-[#1c1c1e]/95 p-3 shadow-2xl backdrop-blur-xl">
                  <textarea
                    ref={captionRef}
                    value={caption}
                    onChange={(e) => setCaption(e.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' && !event.shiftKey) {
                        event.preventDefault();
                        if (canPost) handlePublish();
                      }
                    }}
                    maxLength={200}
                    rows={1}
                    placeholder="Write a caption..."
                    className="block min-h-[48px] max-h-28 w-full resize-none bg-transparent px-1 py-2 text-[15px] font-medium leading-6 text-white outline-none placeholder:text-white/40"
                  />
                  <div className="mt-1 flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={openFilePicker}
                      className="inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-xs font-bold text-white/70 transition hover:text-white"
                    >
                      <GalleryIcon className="h-4 w-4" />
                      Gallery
                    </button>
                    <button
                      type="button"
                      onClick={handlePublish}
                      disabled={!canPost}
                      aria-label={uploading ? 'Posting' : 'Post'}
                      className={`flex h-11 items-center gap-2 rounded-full px-6 text-sm font-extrabold transition active:scale-95 ${canPost ? 'bg-[var(--ochi-accent-strong)] text-[var(--ochi-on-accent)]' : 'bg-[var(--ochi-accent-strong)] text-[var(--ochi-on-accent)] opacity-40'} disabled:cursor-not-allowed`}
                    >
                      {uploading ? (
                        <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden="true" />
                      ) : null}
                      {uploading ? 'Posting…' : 'Post'}
                    </button>
                  </div>
                  {status ? <p className="mt-2 text-center text-[11px] font-medium text-white/50" role="status">{status}</p> : null}
                </div>
              </div>
            </>
          ) : null}
        </div>
      </div>
      )}

      <input ref={fileInputRef} type="file" accept="image/*,video/*" className="hidden" onChange={handleFileChange} />
      <canvas ref={canvasRef} className="hidden" />
    </DashboardShell>
  );
}

export default UploadPage;
