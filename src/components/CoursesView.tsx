import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { motion } from 'motion/react';
import {
  CourseItem,
  CourseLessonPart,
  CourseMaterialItem,
  VideoSizePreset,
  QuizQuestion,
  TestItem,
  User,
  ADMIN_EMAIL,
  OFFICIAL_YOUTUBE_URL,
} from '../types';
import { playKitestSound } from './KitestEmblem';
import { getKitestAuthHeaders } from '../utils/authHeaders';
import {
  Video,
  Plus,
  Play,
  Layers,
  Maximize2,
  MessageSquare,
  FileCheck2,
  CheckCircle2,
  XCircle,
  Trash2,
  Sparkles,
  Upload,
  ExternalLink,
  Send,
  BookOpen,
  UserCheck,
  Lock,
  ArrowRight,
  ArrowLeft,
  HelpCircle,
  Search,
  Award,
  Clock,
  Edit3,
  Subtitles,
  Download,
  GraduationCap,
  Users,
  BarChart3,
  ChevronRight,
  Check,
  RotateCcw,
} from 'lucide-react';
import coverCodingImg from '../assets/images/quiz_coding_logic_1795964415103.jpg';
import coverMathImg from '../assets/images/quiz_math_geometry_1795964414463.jpg';
import coverScienceImg from '../assets/images/quiz_science_physics_1795964414202.jpg';
import coverGeoImg from '../assets/images/quiz_world_geography_1795964414179.jpg';
import coverDefaultImg from '../assets/images/kitest_feature_course_1791123745671.jpg';
import coverWorkspaceImg from '../assets/images/mohirdev_ai_workspace_1795275930710.jpg';

export interface CoursesViewProps {
  courses: CourseItem[];
  tests: TestItem[];
  currentUser: User | null;
  isAdminUnlocked: boolean;
  adminPasscode: string;
  soundEnabled?: boolean;
  focusedCourseId?: string | null;
  onClearFocusedCourse?: () => void;
  onOpenAiCourseCreator?: (promptText: string) => void;
  onRefreshState: () => Promise<void>;
  onSelectTest: (test: TestItem) => void;
  onRequireLogin: () => void;
  onUpdateUser?: (user: User) => void;
}

type AcademyViewMode =
  | 'home'
  | 'course_overview'
  | 'theater'
  | 'student_dashboard'
  | 'admin_studio';

type TheaterTab = 'notes' | 'ai_tutor' | 'quiz' | 'comments';
type AdminSubTab = 'courses' | 'editor' | 'students';

const SUBJECT_OPTIONS = [
  'Barchasi',
  'Matematika',
  'Informatika',
  'Fizika',
  'Ingliz tili',
  'Kimyo va Biologiya',
  'Tarix va Huquq',
  'Ona tili',
  'Mantiq va IQ',
];

const LEVEL_OPTIONS: Array<CourseItem['level'] | 'Barchasi'> = [
  'Barchasi',
  'Boshlangich',
  "O'rta",
  'Pro',
  'Olimpiada',
];

function getCourseCoverFallback(course: { subject?: string; title?: string; coverImageUrl?: string }): string {
  if (course.coverImageUrl && course.coverImageUrl.trim()) {
    return course.coverImageUrl.trim();
  }
  const hay = `${course.subject || ''} ${course.title || ''}`.toLowerCase();
  if (/dastur|python|js|react|informatik|kod|ai|algoritm/.test(hay)) return coverCodingImg;
  if (/matemat|algebra|geometriya|chsb|dtm/.test(hay)) return coverMathImg;
  if (/fizik|kimyo|biolog/.test(hay)) return coverScienceImg;
  if (/tarix|geograf|huquq/.test(hay)) return coverGeoImg;
  if (/ingliz|til|ielts|cefr/.test(hay)) return coverWorkspaceImg;
  return coverDefaultImg;
}

function extractYouTubeEmbedUrl(url: string): string | null {
  const trimmed = String(url || '').trim();
  if (!trimmed) return null;
  try {
    if (trimmed.includes('youtube.com/embed/')) return trimmed;
    const shortMatch = trimmed.match(/youtu\.be\/([a-zA-Z0-9_-]{6,})/);
    if (shortMatch?.[1]) return `https://www.youtube.com/embed/${shortMatch[1]}`;
    const watchMatch = trimmed.match(/[?&]v=([a-zA-Z0-9_-]{6,})/);
    if (watchMatch?.[1]) return `https://www.youtube.com/embed/${watchMatch[1]}`;
    const shortsMatch = trimmed.match(/youtube\.com\/shorts\/([a-zA-Z0-9_-]{6,})/);
    if (shortsMatch?.[1]) return `https://www.youtube.com/embed/${shortsMatch[1]}`;
  } catch {}
  return null;
}

function createEmptyLessonPart(idx: number): CourseLessonPart {
  return {
    id: `part_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
    partNumber: idx,
    moduleTitle: idx === 1 ? '1-Modul: Asoslar' : '',
    title: `${idx}-dars: Yangi mavzu`,
    durationMin: 15,
    videoUrl: '',
    videoSizePreset: 'lg',
    customWidthPx: 860,
    aspectRatio: '16:9',
    authorMessage: '',
    subtitlesText: '',
    materials: [],
    isPreviewFree: idx === 1,
    attachedTestId: '',
    inlineQuestions: [],
  };
}

function getCourseDurationText(course: CourseItem): string {
  if (course.durationLabel && course.durationLabel.trim()) return course.durationLabel.trim();
  const totalMin = course.lessons.reduce((acc, l) => acc + (Number(l.durationMin) || 12), 0);
  if (totalMin >= 60) {
    const h = Math.floor(totalMin / 60);
    const m = totalMin % 60;
    return m > 0 ? `${h} soat ${m} daq` : `${h} soat`;
  }
  return `${totalMin} daqiqa`;
}

export const CoursesView: React.FC<CoursesViewProps> = ({
  courses,
  tests,
  currentUser,
  isAdminUnlocked,
  adminPasscode,
  soundEnabled = true,
  focusedCourseId = null,
  onClearFocusedCourse,
  onOpenAiCourseCreator,
  onRefreshState,
  onSelectTest,
  onRequireLogin,
  onUpdateUser,
}) => {
  const isCreatorOrAdmin =
    isAdminUnlocked ||
    (Boolean(currentUser) &&
      (currentUser!.role === 'creator' ||
        currentUser!.role === 'admin' ||
        (currentUser!.email || '').trim().toLowerCase() === ADMIN_EMAIL.toLowerCase()));

  const [viewMode, setViewMode] = useState<AcademyViewMode>('home');
  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(courses[0]?.id || null);
  const [activePartIndex, setActivePartIndex] = useState<number>(0);

  // Catalog Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [subjectFilter, setSubjectFilter] = useState<string>('Barchasi');
  const [levelFilter, setLevelFilter] = useState<string>('Barchasi');

  // Theater Controls
  const [theaterTab, setTheaterTab] = useState<TheaterTab>('notes');
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1);
  const [showSubtitles, setShowSubtitles] = useState<boolean>(false);
  const [showSyllabusSidebar, setShowSyllabusSidebar] = useState<boolean>(true);
  const [viewerSizePreset, setViewerSizePreset] = useState<VideoSizePreset>('lg');
  const [statusBanner, setStatusBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const playerContainerRef = useRef<HTMLDivElement | null>(null);
  const lastSavedPosRef = useRef<number>(0);

  // Embedded Lesson AI Tutor State
  const [aiTutorInput, setAiTutorInput] = useState('');
  const [aiTutorBusy, setAiTutorBusy] = useState(false);
  const [aiTutorAnswer, setAiTutorAnswer] = useState<string>('');
  const [aiTutorQuiz, setAiTutorQuiz] = useState<
    Array<{ text: string; options: string[]; correctOptionIndex: number; explanation?: string }>
  >([]);
  const [aiQuizAnswers, setAiQuizAnswers] = useState<Record<number, number>>({});

  // Inline Lesson Quiz & Comments
  const [inlineAnswers, setInlineAnswers] = useState<Record<string, number>>({});
  const [quizResultBanner, setQuizResultBanner] = useState<{
    earnedPoints: number;
    earnedCoins: number;
    earnedStars: number;
    percentage: number;
    multiplier: number;
  } | null>(null);
  const [isSubmittingQuiz, setIsSubmittingQuiz] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [isPostingComment, setIsPostingComment] = useState(false);

  // Student Certificate Claim
  const [claimingCertCourseId, setClaimingCertCourseId] = useState<string | null>(null);

  // Admin / Instructor Studio State
  const [adminSubTab, setAdminSubTab] = useState<AdminSubTab>('courses');
  const [editingCourseId, setEditingCourseId] = useState<string | null>(null);
  const [courseTitle, setCourseTitle] = useState('');
  const [courseSubject, setCourseSubject] = useState('Informatika');
  const [courseLevel, setCourseLevel] = useState<CourseItem['level']>("O'rta");
  const [courseDurationLabel, setCourseDurationLabel] = useState('');
  const [courseCoverUrl, setCourseCoverUrl] = useState('');
  const [courseInstructorBio, setCourseInstructorBio] = useState('');
  const [courseDescription, setCourseDescription] = useState('');
  const [courseAttachedTestId, setCourseAttachedTestId] = useState('');
  const [courseIsFeatured, setCourseIsFeatured] = useState(false);
  const [courseCertificateEnabled, setCourseCertificateEnabled] = useState(true);
  const [courseRequiresApproval, setCourseRequiresApproval] = useState(false);
  const [builderLessons, setBuilderLessons] = useState<CourseLessonPart[]>([createEmptyLessonPart(1)]);
  const [activeBuilderPartIdx, setActiveBuilderPartIdx] = useState(0);
  const [isSavingCourse, setIsSavingCourse] = useState(false);
  const [aiCoursePrompt, setAiCoursePrompt] = useState('');

  // Inline Question & Material Builder Inputs inside Editor
  const [newQText, setNewQText] = useState('');
  const [newQOpts, setNewQOpts] = useState<string[]>(['', '', '', '']);
  const [newQCorrect, setNewQCorrect] = useState(0);
  const [newQExplanation, setNewQExplanation] = useState('');
  const [newMatTitle, setNewMatTitle] = useState('');
  const [newMatUrl, setNewMatUrl] = useState('');
  const [newMatType, setNewMatType] = useState<CourseMaterialItem['type']>('pdf');
  const videoFileInputRef = useRef<HTMLInputElement | null>(null);

  // Creator Role Request for regular students
  const [requestNote, setRequestNote] = useState('');
  const [isRequestingCreator, setIsRequestingCreator] = useState(false);

  // Auto-open course when triggered from KITESTAI
  useEffect(() => {
    if (!focusedCourseId) return;
    const found = courses.find((c) => c.id === focusedCourseId);
    if (found) {
      setSelectedCourseId(found.id);
      setActivePartIndex(0);
      setViewMode('theater');
      setTheaterTab('notes');
    }
    onClearFocusedCourse?.();
  }, [focusedCourseId, courses, onClearFocusedCourse]);

  // Derived Progress Helpers
  const getUserCourseProgress = useCallback(
    (course: CourseItem) => {
      if (!currentUser) {
        return {
          completedIds: [] as string[],
          percent: 0,
          lastLessonId: course.lessons[0]?.id,
          lastPositionSec: 0,
          updatedAt: '',
          certificateSerial: '',
        };
      }
      const prog = course.progressMap?.[currentUser.id];
      const completedIds = Array.isArray(prog?.completedLessonIds) ? prog!.completedLessonIds : [];
      const total = Math.max(1, course.lessons.length);
      const calcPct = Math.round((completedIds.length / total) * 100);
      const isCompletedLegacy = (course.completedUserIds || []).includes(currentUser.id);
      const percent = Math.max(Number(prog?.percent || 0), calcPct, isCompletedLegacy ? 100 : 0);
      return {
        completedIds,
        percent: Math.min(100, percent),
        lastLessonId: prog?.lastLessonId || course.lessons[0]?.id,
        lastPositionSec: Number(prog?.lastPositionSec || 0),
        updatedAt: prog?.updatedAt || '',
        certificateSerial: prog?.certificateSerial || '',
      };
    },
    [currentUser]
  );

  const activeCourse = useMemo(() => {
    if (!courses.length) return null;
    return courses.find((c) => c.id === selectedCourseId) || courses[0];
  }, [courses, selectedCourseId]);

  const currentLessonPart = useMemo(() => {
    if (!activeCourse || !activeCourse.lessons.length) return null;
    const idx = Math.min(Math.max(0, activePartIndex), activeCourse.lessons.length - 1);
    return activeCourse.lessons[idx];
  }, [activeCourse, activePartIndex]);

  const getPendingList = (c: CourseItem): string[] => {
    return Array.from(
      new Set([...(c.pendingEnrollmentUserIds || []), ...(c.pendingUserIds || [])])
    );
  };

  const isEnrolledInCourse = useCallback(
    (course: CourseItem | null): boolean => {
      if (!course) return false;
      if (isCreatorOrAdmin) return true;
      if (!course.requiresApproval) return true;
      if (!currentUser) return false;
      if (course.authorId === currentUser.id) return true;
      return (course.enrolledUserIds || []).includes(currentUser.id);
    },
    [currentUser, isCreatorOrAdmin]
  );

  // Filtered Courses for Catalog
  const filteredCourses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return courses.filter((c) => {
      if (subjectFilter !== 'Barchasi') {
        const subLow = (c.subject || '').toLowerCase();
        if (!subLow.includes(subjectFilter.toLowerCase())) return false;
      }
      if (levelFilter !== 'Barchasi' && (c.level || "O'rta") !== levelFilter) {
        return false;
      }
      if (q) {
        const hay = `${c.title} ${c.subject} ${c.description} ${c.authorName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [courses, searchQuery, subjectFilter, levelFilter]);

  const continueWatchingCourses = useMemo(() => {
    if (!currentUser) return [];
    return courses.filter((c) => {
      const prog = c.progressMap?.[currentUser.id];
      return Boolean(prog && (prog.lastLessonId || (prog.completedLessonIds?.length || 0) > 0));
    });
  }, [courses, currentUser]);

  const featuredCourses = useMemo(() => {
    const marked = filteredCourses.filter((c) => c.isFeatured);
    return marked.length > 0 ? marked : filteredCourses.slice(0, 3);
  }, [filteredCourses]);

  const popularCourses = useMemo(() => {
    return [...filteredCourses].sort((a, b) => (b.viewsCount || 0) - (a.viewsCount || 0));
  }, [filteredCourses]);

  const newestCourses = useMemo(() => {
    return [...filteredCourses].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }, [filteredCourses]);

  // Helper to apply playback rate when video element loads/updates
  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.playbackRate = playbackSpeed;
    }
  }, [playbackSpeed, currentLessonPart?.id]);

  // Save Progress API helper
  const saveLessonProgress = useCallback(
    async (
      courseId: string,
      lessonId: string,
      opts?: { completed?: boolean; lastPositionSec?: number; silent?: boolean }
    ) => {
      if (!currentUser || currentUser.isIncognito) return;
      try {
        const headers = await getKitestAuthHeaders({ 'Content-Type': 'application/json' });
        const res = await fetch(`/api/courses/${encodeURIComponent(courseId)}/progress`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            userId: currentUser.id,
            lessonId,
            ...(opts?.completed !== undefined ? { completed: opts.completed } : {}),
            ...(opts?.lastPositionSec !== undefined
              ? { lastPositionSec: opts.lastPositionSec }
              : {}),
          }),
        });
        if (res.ok && !opts?.silent) {
          await onRefreshState();
        }
      } catch {}
    },
    [currentUser, onRefreshState]
  );

  // Open a course into Overview or resume Theater
  const handleOpenCourseOverview = (course: CourseItem) => {
    setSelectedCourseId(course.id);
    setStatusBanner(null);
    setViewMode('course_overview');
  };

  const handleEnterTheater = (course: CourseItem, lessonIdx?: number) => {
    setSelectedCourseId(course.id);
    const prog = getUserCourseProgress(course);
    let targetIdx = 0;
    if (typeof lessonIdx === 'number') {
      targetIdx = Math.min(Math.max(0, lessonIdx), Math.max(0, course.lessons.length - 1));
    } else if (prog.lastLessonId) {
      const foundIdx = course.lessons.findIndex((l) => l.id === prog.lastLessonId);
      if (foundIdx >= 0) targetIdx = foundIdx;
    }
    setActivePartIndex(targetIdx);
    setTheaterTab('notes');
    setAiTutorAnswer('');
    setAiTutorQuiz([]);
    setQuizResultBanner(null);
    setInlineAnswers({});
    setViewMode('theater');
  };

  const handleEnrollOrRequest = async (course: CourseItem) => {
    if (!currentUser || currentUser.isIncognito) {
      onRequireLogin();
      return;
    }
    setStatusBanner(null);
    try {
      const headers = await getKitestAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch(`/api/courses/${encodeURIComponent(course.id)}/enroll`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ userId: currentUser.id }),
      });
      const data = await res.json();
      if (res.ok) {
        playKitestSound('success', soundEnabled);
        setStatusBanner({ type: 'ok', text: data.message || 'Muvaffaqiyatli bajarildi!' });
        await onRefreshState();
        if (data.enrolled) {
          handleEnterTheater(course, 0);
        }
      } else {
        setStatusBanner({ type: 'err', text: data.error || "Xatolik yuz berdi." });
      }
    } catch {
      setStatusBanner({ type: 'err', text: "Server bilan bog'lanishda xatolik." });
    }
  };

  const handleClaimCertificate = async (course: CourseItem) => {
    if (!currentUser || currentUser.isIncognito) {
      onRequireLogin();
      return;
    }
    setClaimingCertCourseId(course.id);
    setStatusBanner(null);
    try {
      const headers = await getKitestAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch(
        `/api/courses/${encodeURIComponent(course.id)}/claim-certificate`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify({ userId: currentUser.id }),
        }
      );
      const data = await res.json();
      if (res.ok && data.success) {
        playKitestSound('victory', soundEnabled);
        if (data.user && onUpdateUser) onUpdateUser(data.user);
        setStatusBanner({
          type: 'ok',
          text: `Tabriklaymiz! "${course.title}" sertifikati (${data.certificate?.serialNumber}) berildi!`,
        });
        await onRefreshState();
      } else {
        setStatusBanner({ type: 'err', text: data.error || 'Sertifikat olishda xatolik.' });
      }
    } catch {
      setStatusBanner({ type: 'err', text: "Server bilan bog'lanishda xatolik." });
    } finally {
      setClaimingCertCourseId(null);
    }
  };

  // Embedded AI Tutor Action
  const handleRunAiTutor = async (mode: 'ask' | 'summary' | 'quiz' | 'explain') => {
    if (!activeCourse || !currentLessonPart) return;
    if (mode === 'ask' && !aiTutorInput.trim()) return;
    setAiTutorBusy(true);
    setStatusBanner(null);
    try {
      const headers = await getKitestAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch(`/api/courses/${encodeURIComponent(activeCourse.id)}/ai-tutor`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          lessonId: currentLessonPart.id,
          mode,
          question: aiTutorInput.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusBanner({ type: 'err', text: data.error || 'AI Ustoz javob bera olmadi.' });
      } else if (mode === 'quiz' && Array.isArray(data.questions)) {
        setAiTutorQuiz(data.questions);
        setAiQuizAnswers({});
        setAiTutorAnswer('');
      } else {
        setAiTutorAnswer(String(data.answer || ''));
        if (mode === 'ask') setAiTutorInput('');
      }
    } catch {
      setStatusBanner({ type: 'err', text: "AI Ustoz bilan bog'lanishda xatolik." });
    } finally {
      setAiTutorBusy(false);
    }
  };

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCourse || !commentText.trim()) return;
    if (!currentUser || currentUser.isIncognito) {
      onRequireLogin();
      return;
    }
    setIsPostingComment(true);
    try {
      const headers = await getKitestAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch(`/api/courses/${encodeURIComponent(activeCourse.id)}/comments`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          partId: currentLessonPart?.id,
          userId: currentUser.id,
          userName: currentUser.name,
          username: currentUser.username,
          userRole: currentUser.role,
          userAvatarUrl: currentUser.avatarUrl,
          text: commentText.trim(),
        }),
      });
      if (res.ok) {
        setCommentText('');
        playKitestSound('success', soundEnabled);
        await onRefreshState();
      }
    } finally {
      setIsPostingComment(false);
    }
  };

  // Builder Helpers
  const resetEditor = () => {
    setEditingCourseId(null);
    setCourseTitle('');
    setCourseSubject('Informatika');
    setCourseLevel("O'rta");
    setCourseDurationLabel('');
    setCourseCoverUrl('');
    setCourseInstructorBio('');
    setCourseDescription('');
    setCourseAttachedTestId('');
    setCourseIsFeatured(false);
    setCourseCertificateEnabled(true);
    setCourseRequiresApproval(false);
    setBuilderLessons([createEmptyLessonPart(1)]);
    setActiveBuilderPartIdx(0);
    setStatusBanner(null);
  };

  const openCourseInEditor = (course: CourseItem) => {
    setEditingCourseId(course.id);
    setCourseTitle(course.title || '');
    setCourseSubject(course.subject || 'Informatika');
    setCourseLevel(course.level || "O'rta");
    setCourseDurationLabel(course.durationLabel || '');
    setCourseCoverUrl(course.coverImageUrl || '');
    setCourseInstructorBio(course.instructorBio || '');
    setCourseDescription(course.description || '');
    setCourseAttachedTestId(course.attachedTestId || '');
    setCourseIsFeatured(Boolean(course.isFeatured));
    setCourseCertificateEnabled(course.certificateEnabled !== false);
    setCourseRequiresApproval(Boolean(course.requiresApproval));
    setBuilderLessons(
      course.lessons.length > 0
        ? course.lessons.map((l, idx) => ({
            ...createEmptyLessonPart(idx + 1),
            ...l,
            partNumber: idx + 1,
          }))
        : [createEmptyLessonPart(1)]
    );
    setActiveBuilderPartIdx(0);
    setAdminSubTab('editor');
    setViewMode('admin_studio');
  };

  const handleSaveCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusBanner(null);
    if (!courseTitle.trim()) {
      setStatusBanner({ type: 'err', text: 'Kurs nomini kiriting!' });
      return;
    }
    const validParts = builderLessons.filter(
      (p) => p.videoUrl.trim() || p.authorMessage.trim() || (p.inlineQuestions?.length || 0) > 0
    );
    if (!validParts.length) {
      setStatusBanner({
        type: 'err',
        text: "Kamida 1-dars uchun video havolasi, konspekt yoki test savoli qo'shing!",
      });
      return;
    }

    setIsSavingCourse(true);
    try {
      const headers = await getKitestAuthHeaders({
        'Content-Type': 'application/json',
        ...(adminPasscode ? { 'x-admin-session': adminPasscode } : {}),
      });
      const url = editingCourseId
        ? `/api/courses/${encodeURIComponent(editingCourseId)}`
        : '/api/courses';
      const method = editingCourseId ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers,
        body: JSON.stringify({
          title: courseTitle.trim(),
          subject: courseSubject,
          level: courseLevel,
          durationLabel: courseDurationLabel.trim(),
          description: courseDescription.trim(),
          coverImageUrl: courseCoverUrl.trim(),
          instructorBio: courseInstructorBio.trim(),
          isFeatured: courseIsFeatured,
          certificateEnabled: courseCertificateEnabled,
          requiresApproval: courseRequiresApproval,
          attachedTestId: courseAttachedTestId || undefined,
          lessons: builderLessons.map((l, idx) => ({ ...l, partNumber: idx + 1 })),
          creatorUserId: currentUser?.id,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusBanner({ type: 'err', text: data.error || "Saqlashda xatolik yuz berdi." });
      } else {
        playKitestSound('victory', soundEnabled);
        setStatusBanner({
          type: 'ok',
          text: editingCourseId ? 'Kurs muvaffaqiyatli yangilandi!' : 'Yangi kurs chop etildi!',
        });
        await onRefreshState();
        if (data.course?.id) setSelectedCourseId(data.course.id);
        setAdminSubTab('courses');
      }
    } catch {
      setStatusBanner({ type: 'err', text: "Server bilan bog'lanishda xatolik." });
    } finally {
      setIsSavingCourse(false);
    }
  };

  const handleDeleteCourse = async (courseId: string) => {
    try {
      const headers = await getKitestAuthHeaders({
        ...(adminPasscode ? { 'x-admin-session': adminPasscode } : {}),
      });
      const res = await fetch(`/api/courses/${encodeURIComponent(courseId)}`, {
        method: 'DELETE',
        headers,
      });
      if (res.ok) {
        playKitestSound('click', soundEnabled);
        setStatusBanner({ type: 'ok', text: "Kurs o'chirildi." });
        if (selectedCourseId === courseId) setSelectedCourseId(null);
        await onRefreshState();
      }
    } catch {}
  };

  const handleApproveEnrollment = async (courseId: string, userId: string, approve: boolean) => {
    try {
      const headers = await getKitestAuthHeaders({
        'Content-Type': 'application/json',
        ...(adminPasscode ? { 'x-admin-session': adminPasscode } : {}),
      });
      const res = await fetch(`/api/courses/${encodeURIComponent(courseId)}/approve-join`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ userId, approve }),
      });
      if (res.ok) {
        playKitestSound('success', soundEnabled);
        setStatusBanner({
          type: 'ok',
          text: approve ? "O'quvchi kursga tasdiqlandi." : "So'rov rad etildi.",
        });
        await onRefreshState();
      }
    } catch {}
  };

  const activeBuilderPart = builderLessons[activeBuilderPartIdx] || builderLessons[0];
  const updateActiveBuilderPart = (patch: Partial<CourseLessonPart>) => {
    setBuilderLessons((prev) =>
      prev.map((p, idx) => (idx === activeBuilderPartIdx ? { ...p, ...patch } : p))
    );
  };

  const handleVideoFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 24 * 1024 * 1024) {
      setStatusBanner({
        type: 'err',
        text: "Video fayl 24 MB dan oshmasligi kerak. Katta videolar uchun YouTube yoki MP4 URL kiriting.",
      });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      updateActiveBuilderPart({ videoUrl: String(reader.result || '') });
    };
    reader.readAsDataURL(file);
  };

  // Student dashboard metrics
  const studentMetrics = useMemo(() => {
    const list = courses.map((c) => ({
      course: c,
      progress: getUserCourseProgress(c),
      enrolled: isEnrolledInCourse(c),
    }));
    const started = list.filter(
      (item) =>
        item.progress.completedIds.length > 0 ||
        Boolean(item.progress.lastLessonId && item.progress.updatedAt) ||
        (currentUser && (item.course.enrolledUserIds || []).includes(currentUser.id))
    );
    const completed = started.filter((item) => item.progress.percent >= 100);
    const avgPct =
      started.length > 0
        ? Math.round(started.reduce((s, item) => s + item.progress.percent, 0) / started.length)
        : 0;
    const totalDoneLessons = started.reduce(
      (s, item) => s + item.progress.completedIds.length,
      0
    );
    const history = [...started]
      .filter((item) => item.progress.updatedAt)
      .sort(
        (a, b) =>
          new Date(b.progress.updatedAt).getTime() - new Date(a.progress.updatedAt).getTime()
      );
    return { started, completed, avgPct, totalDoneLessons, history };
  }, [courses, currentUser, getUserCourseProgress, isEnrolledInCourse]);

  const userCertificates = useMemo(() => {
    return currentUser?.purchasedCertificates || [];
  }, [currentUser?.purchasedCertificates]);

  return (
    <div className="space-y-6 pb-12">
      {/* Top 3-Zone Academy Navigation Bar */}
      <header className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-4 shadow-sm">
        <button
          type="button"
          onClick={() => setViewMode('home')}
          className="text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-2.5"
        >
          <span className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center">
            <GraduationCap className="w-4 h-4" />
          </span>
          <span>KITEST Video Academy</span>
        </button>

        <nav className="flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300 overflow-x-auto">
          <button
            type="button"
            onClick={() => setViewMode('home')}
            className={`whitespace-nowrap shrink-0 pb-0.5 transition-colors cursor-pointer border-b-2 ${
              viewMode === 'home' || viewMode === 'course_overview' || viewMode === 'theater'
                ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400 font-semibold'
                : 'border-transparent hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Kurslar Katalogi
          </button>
          <button
            type="button"
            onClick={() => {
              if (!currentUser || currentUser.isIncognito) {
                onRequireLogin();
                return;
              }
              setViewMode('student_dashboard');
            }}
            className={`whitespace-nowrap shrink-0 pb-0.5 transition-colors cursor-pointer border-b-2 ${
              viewMode === 'student_dashboard'
                ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400 font-semibold'
                : 'border-transparent hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            O&apos;quvchi Kabineti
          </button>
          <button
            type="button"
            onClick={() => {
              setViewMode('admin_studio');
              setAdminSubTab('courses');
            }}
            className={`whitespace-nowrap shrink-0 pb-0.5 transition-colors cursor-pointer border-b-2 ${
              viewMode === 'admin_studio'
                ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400 font-semibold'
                : 'border-transparent hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {isCreatorOrAdmin ? 'Admin va Ustoz Paneli' : 'Ustozlik Studiyasi'}
          </button>
        </nav>

        <div className="shrink-0">
          {isCreatorOrAdmin ? (
            <button
              type="button"
              onClick={() => {
                resetEditor();
                setViewMode('admin_studio');
                setAdminSubTab('editor');
              }}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>Yangi Kurs Qo&apos;shish</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                if (!currentUser || currentUser.isIncognito) {
                  onRequireLogin();
                  return;
                }
                setViewMode('student_dashboard');
              }}
              className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-indigo-600 hover:bg-slate-800 dark:hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <Award className="w-4 h-4" />
              <span>Kabinetim</span>
            </button>
          )}
        </div>
      </header>

      {/* Global Feedback Banner */}
      {statusBanner && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-medium flex items-center justify-between gap-3 ${
            statusBanner.type === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
              : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
          }`}
        >
          <span className="flex items-center gap-2">
            {statusBanner.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <XCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{statusBanner.text}</span>
          </span>
          <button
            type="button"
            onClick={() => setStatusBanner(null)}
            className="text-xs font-semibold opacity-70 hover:opacity-100 cursor-pointer"
          >
            Yopish
          </button>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 1. VIDEO ACADEMY HOME PAGE                                            */}
      {/* ===================================================================== */}
      {viewMode === 'home' && (
        <div className="space-y-8">
          {/* Clean Coursera/Mohirdev Hero & Large Search */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 sm:p-8 shadow-sm">
            <div className="max-w-3xl space-y-4">
              <div className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                KITEST Akademik Ta&apos;lim · Sertifikatlangan Video Darslar
              </div>
              <h1 className="text-2xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white leading-tight [text-wrap:balance]">
                Zamonaviy fanlar va kasblarni tizimli video kurslar orqali o&apos;rganing
              </h1>
              <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
                Har bir video darsga AI Ustoz, yuklab olinadigan konspektlar, avtomatik saqlanuvchi progress va bitiruv sertifikati biriktirilgan.
              </p>

              {/* Search Input */}
              <div className="pt-2 flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Kurs nomi, fan yoki ustoz bo'yicha qidiring..."
                    className="w-full pl-10 pr-4 py-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-indigo-600"
                  />
                </div>
                <select
                  value={levelFilter}
                  onChange={(e) => setLevelFilter(e.target.value)}
                  className="px-4 py-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-indigo-600"
                >
                  {LEVEL_OPTIONS.map((lvl) => (
                    <option key={lvl} value={lvl}>
                      {lvl === 'Barchasi' ? 'Barcha darajalar' : lvl}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Category Filter Tabs */}
            <div className="mt-6 pt-5 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2 overflow-x-auto pb-1">
              {SUBJECT_OPTIONS.map((subj) => {
                const active = subjectFilter === subj;
                return (
                  <button
                    key={subj}
                    type="button"
                    onClick={() => setSubjectFilter(subj)}
                    className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      active
                        ? 'bg-slate-900 dark:bg-indigo-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                    }`}
                  >
                    {subj}
                  </button>
                );
              })}
            </div>
          </section>

          {/* Continue Watching Shelf */}
          {continueWatchingCourses.length > 0 && (
            <section className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  Davom ettirish
                </h2>
                <button
                  type="button"
                  onClick={() => setViewMode('student_dashboard')}
                  className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                >
                  Barcha progresslar →
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {continueWatchingCourses.slice(0, 3).map((course) => {
                  const prog = getUserCourseProgress(course);
                  const resumeLesson =
                    course.lessons.find((l) => l.id === prog.lastLessonId) || course.lessons[0];
                  return (
                    <div
                      key={`cont_${course.id}`}
                      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex flex-col justify-between gap-4 shadow-sm"
                    >
                      <div className="space-y-1.5">
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {course.subject} · {prog.percent}% bajarildi
                        </div>
                        <h3 className="text-sm font-bold text-slate-900 dark:text-white line-clamp-1">
                          {course.title}
                        </h3>
                        <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-1">
                          Oxirgi dars: {resumeLesson?.title || '1-dars'}
                        </p>
                      </div>
                      <div className="space-y-2.5">
                        <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div
                            style={{ width: `${prog.percent}%` }}
                            className="h-full bg-indigo-600 transition-all"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => handleEnterTheater(course)}
                          className="w-full py-2 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                        >
                          <Play className="w-3.5 h-3.5" />
                          <span>Davom ettirish</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Featured Courses */}
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                Tavsiya etilgan kurslar
              </h2>
              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {filteredCourses.length} ta kurs
              </span>
            </div>

            {filteredCourses.length === 0 ? (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center space-y-3">
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  Qidiruv bo&apos;yicha kurs topilmadi. Filtrlarni tozalab ko&apos;ring.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setSubjectFilter('Barchasi');
                    setLevelFilter('Barchasi');
                  }}
                  className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
                >
                  Filtrlarni tiklash
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {featuredCourses.map((course) => {
                  const prog = getUserCourseProgress(course);
                  return (
                    <article
                      key={`feat_${course.id}`}
                      onClick={() => handleOpenCourseOverview(course)}
                      className="group bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden flex flex-col justify-between cursor-pointer hover:border-indigo-400 dark:hover:border-indigo-500 transition-colors shadow-sm"
                    >
                      <div>
                        <div className="relative h-44 bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <img
                            src={getCourseCoverFallback(course)}
                            alt={course.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-slate-950/20 to-transparent" />
                          <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between text-xs text-white font-medium">
                            <span>{course.subject}</span>
                            <span className="tabular-nums">{course.lessons.length} ta dars</span>
                          </div>
                        </div>
                        <div className="p-5 space-y-2">
                          <div className="text-xs text-slate-500 dark:text-slate-400">
                            {course.level || "O'rta"} · {getCourseDurationText(course)} · ★ {(course.rating || 4.9).toFixed(1)}
                          </div>
                          <h3 className="text-base font-bold text-slate-900 dark:text-white leading-snug line-clamp-2">
                            {course.title}
                          </h3>
                          <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed">
                            {course.description || 'Tizimli video darslar va amaliy testlar.'}
                          </p>
                        </div>
                      </div>
                      <div className="px-5 py-3.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-slate-700 dark:text-slate-200 truncate">
                          {course.authorName}
                        </span>
                        <span className="font-semibold text-indigo-600 dark:text-indigo-400 whitespace-nowrap shrink-0">
                          {prog.percent > 0 ? `${prog.percent}% · Davom` : 'Batafsil →'}
                        </span>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* Popular & New Courses */}
          {filteredCourses.length > 0 && (
            <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Mashhur kurslar
                </h2>
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {popularCourses.slice(0, 4).map((c) => (
                    <button
                      key={`pop_${c.id}`}
                      type="button"
                      onClick={() => handleOpenCourseOverview(c)}
                      className="w-full py-3 flex items-center justify-between gap-3 text-left hover:opacity-85 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {c.title}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {c.subject} · {c.authorName} · {c.viewsCount || 0} ko&apos;rish
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                    </button>
                  ))}
                </div>
              </div>

              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Yangi qo&apos;shilgan kurslar
                </h2>
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {newestCourses.slice(0, 4).map((c) => (
                    <button
                      key={`new_${c.id}`}
                      type="button"
                      onClick={() => handleOpenCourseOverview(c)}
                      className="w-full py-3 flex items-center justify-between gap-3 text-left hover:opacity-85 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {c.title}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {c.lessons.length} ta dars · {getCourseDurationText(c)} · {c.level || "O'rta"}
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                    </button>
                  ))}
                </div>
              </div>
            </section>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* 2. COURSE OVERVIEW PAGE                                               */}
      {/* ===================================================================== */}
      {viewMode === 'course_overview' && activeCourse && (
        <div className="space-y-6">
          <button
            type="button"
            onClick={() => setViewMode('home')}
            className="text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-indigo-600 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Katalogga qaytish</span>
          </button>

          {/* Hero Overview Banner */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 shadow-sm items-stretch">
            <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-between space-y-6">
              <div className="space-y-3">
                <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                  {activeCourse.subject} · {activeCourse.level || "O'rta"} · {activeCourse.lessons.length} ta dars ·{' '}
                  {getCourseDurationText(activeCourse)}
                </div>
                <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white leading-tight [text-wrap:balance]">
                  {activeCourse.title}
                </h1>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {activeCourse.description || "Ushbu kurs nazariy bilimlar va amaliy ko'nikmalarni birlashtiradi."}
                </p>
              </div>

              <div className="space-y-4">
                {(() => {
                  const enrolled = isEnrolledInCourse(activeCourse);
                  const pending = currentUser
                    ? getPendingList(activeCourse).includes(currentUser.id)
                    : false;
                  const prog = getUserCourseProgress(activeCourse);

                  if (!enrolled) {
                    return (
                      <div className="flex flex-wrap items-center gap-3">
                        <button
                          type="button"
                          disabled={pending}
                          onClick={() => void handleEnrollOrRequest(activeCourse)}
                          className="px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:bg-amber-600 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors"
                        >
                          <Lock className="w-4 h-4" />
                          <span>
                            {pending
                              ? "Admin tasdig'ini kutmoqda..."
                              : "Kursga yozilish (Admin tasdiqlaydi)"}
                          </span>
                        </button>
                        {activeCourse.lessons.some((l) => l.isPreviewFree) && (
                          <button
                            type="button"
                            onClick={() => handleEnterTheater(activeCourse, 0)}
                            className="px-5 py-3 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-sm font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            Bepul kirish darsini ko&apos;rish
                          </button>
                        )}
                      </div>
                    );
                  }

                  return (
                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        onClick={() => handleEnterTheater(activeCourse)}
                        className="px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors"
                      >
                        <Play className="w-4 h-4" />
                        <span>
                          {prog.percent > 0
                            ? `Kursni davom ettirish (${prog.percent}%)`
                            : 'Kursni boshlash'}
                        </span>
                      </button>
                      {activeCourse.certificateEnabled !== false && prog.percent >= 80 && (
                        <button
                          type="button"
                          disabled={claimingCertCourseId === activeCourse.id}
                          onClick={() => void handleClaimCertificate(activeCourse)}
                          className="px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
                        >
                          <Award className="w-4 h-4" />
                          <span>
                            {prog.certificateSerial
                              ? `Sertifikat: ${prog.certificateSerial}`
                              : 'Bitiruv Sertifikatini Olish'}
                          </span>
                        </button>
                      )}
                      {isCreatorOrAdmin && (
                        <button
                          type="button"
                          onClick={() => openCourseInEditor(activeCourse)}
                          className="px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>Tahrirlash</span>
                        </button>
                      )}
                    </div>
                  );
                })()}
              </div>
            </div>

            <div className="lg:col-span-5 relative min-h-[240px] bg-slate-900">
              <img
                src={getCourseCoverFallback(activeCourse)}
                alt={activeCourse.title}
                referrerPolicy="no-referrer"
                className="w-full h-full lg:h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/70 via-transparent to-transparent" />
            </div>
          </div>

          {/* Instructor + Curriculum Split */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  Kurs Dasturi ({activeCourse.lessons.length} ta dars)
                </h2>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {getCourseDurationText(activeCourse)}
                </span>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {activeCourse.lessons.map((lesson, idx) => {
                  const prog = getUserCourseProgress(activeCourse);
                  const done = prog.completedIds.includes(lesson.id);
                  const canPlay = isEnrolledInCourse(activeCourse) || Boolean(lesson.isPreviewFree);
                  return (
                    <button
                      key={lesson.id}
                      type="button"
                      disabled={!canPlay}
                      onClick={() => handleEnterTheater(activeCourse, idx)}
                      className="w-full py-3.5 flex items-center justify-between gap-4 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 px-2 rounded-lg transition-colors disabled:opacity-50 cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold shrink-0 ${
                            done
                              ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {done ? <Check className="w-4 h-4" /> : idx + 1}
                        </span>
                        <div className="min-w-0">
                          {lesson.moduleTitle && (
                            <div className="text-[11px] font-medium text-indigo-600 dark:text-indigo-400">
                              {lesson.moduleTitle}
                            </div>
                          )}
                          <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                            {lesson.title}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400 shrink-0">
                        <span className="tabular-nums">{lesson.durationMin || 15} daq</span>
                        {canPlay ? <Play className="w-4 h-4 text-indigo-600" /> : <Lock className="w-4 h-4" />}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <aside className="lg:col-span-4 space-y-4">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
                <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  O&apos;qituvchi profili
                </div>
                <div className="flex items-center gap-3">
                  {activeCourse.authorAvatarUrl ? (
                    <img
                      src={activeCourse.authorAvatarUrl}
                      alt={activeCourse.authorName}
                      className="w-12 h-12 rounded-xl object-cover"
                    />
                  ) : (
                    <div className="w-12 h-12 rounded-xl bg-indigo-600 text-white flex items-center justify-center text-lg font-bold">
                      {activeCourse.authorName.charAt(0).toUpperCase()}
                    </div>
                  )}
                  <div>
                    <div className="text-base font-bold text-slate-900 dark:text-white">
                      {activeCourse.authorName}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {activeCourse.subject} · Mentor
                    </div>
                  </div>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {activeCourse.instructorBio ||
                    "Tajribali pedagog va amaliy mutaxassis. Murakkab mavzularni hayotiy misollar bilan sodda tushuntiradi."}
                </p>
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 space-y-1.5">
                  <div>Reyting: ★ {(activeCourse.rating || 4.9).toFixed(1)} / 5.0</div>
                  <div>Sertifikat: {activeCourse.certificateEnabled !== false ? 'Mavjud (80%+)' : 'Berilmaydi'}</div>
                  <div>O&apos;quvchilar: {(activeCourse.enrolledUserIds || []).length + (activeCourse.viewsCount || 0)} ta</div>
                </div>
              </div>
            </aside>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 3. VIDEO THEATER LESSON PLAYER + AI TUTOR + QUIZZES                   */}
      {/* ===================================================================== */}
      {viewMode === 'theater' && activeCourse && currentLessonPart && (
        <div className="space-y-4">
          {/* Top Breadcrumb Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl px-4 py-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setViewMode('course_overview')}
                className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 inline-flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Kurs sahifasi</span>
              </button>
              <div className="min-w-0">
                <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {activeCourse.title} · {currentLessonPart.partNumber}-dars
                </div>
                <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                  {currentLessonPart.title}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowSyllabusSidebar((s) => !s)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                {showSyllabusSidebar ? "Ro'yxatni yashirish" : "Darslar ro'yxati"}
              </button>
              {(() => {
                const prog = getUserCourseProgress(activeCourse);
                const isDone = prog.completedIds.includes(currentLessonPart.id);
                return (
                  <button
                    type="button"
                    onClick={() => {
                      if (!currentUser || currentUser.isIncognito) {
                        onRequireLogin();
                        return;
                      }
                      void saveLessonProgress(activeCourse.id, currentLessonPart.id, {
                        completed: !isDone,
                      });
                    }}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                      isDone
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-900 dark:bg-indigo-600 text-white hover:opacity-90'
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{isDone ? 'Bajarilgan' : 'Bajarildi deb belgilash'}</span>
                  </button>
                );
              })()}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Left Lesson Playlist */}
            {showSyllabusSidebar && (
              <aside className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-4">
                {(() => {
                  const prog = getUserCourseProgress(activeCourse);
                  return (
                    <div className="space-y-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                      <div className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-200">
                        <span>Kurs o&apos;zlashtirilishi</span>
                        <span className="tabular-nums text-indigo-600 dark:text-indigo-400">
                          {prog.percent}%
                        </span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          style={{ width: `${prog.percent}%` }}
                          className="h-full bg-indigo-600 transition-all"
                        />
                      </div>
                      {activeCourse.certificateEnabled !== false && prog.percent >= 80 && (
                        <button
                          type="button"
                          onClick={() => void handleClaimCertificate(activeCourse)}
                          className="w-full mt-2 py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Award className="w-3.5 h-3.5" />
                          <span>Sertifikatni olish</span>
                        </button>
                      )}
                    </div>
                  );
                })()}

                <div className="space-y-1.5 max-h-[540px] overflow-y-auto pr-1">
                  {activeCourse.lessons.map((part, idx) => {
                    const prog = getUserCourseProgress(activeCourse);
                    const done = prog.completedIds.includes(part.id);
                    const active = idx === activePartIndex;
                    const locked =
                      !isEnrolledInCourse(activeCourse) && !part.isPreviewFree;
                    return (
                      <div
                        key={part.id}
                        className={`p-3 rounded-xl border flex items-start gap-2.5 transition-colors ${
                          active
                            ? 'bg-indigo-50 dark:bg-indigo-950/40 border-indigo-300 dark:border-indigo-700'
                            : 'bg-slate-50/60 dark:bg-slate-950/60 border-slate-100 dark:border-slate-800'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={done}
                          disabled={locked}
                          onChange={() => {
                            if (!currentUser || currentUser.isIncognito) {
                              onRequireLogin();
                              return;
                            }
                            void saveLessonProgress(activeCourse.id, part.id, {
                              completed: !done,
                            });
                          }}
                          className="mt-1 w-4 h-4 accent-indigo-600 cursor-pointer shrink-0"
                          title="Bajarildi"
                        />
                        <button
                          type="button"
                          disabled={locked}
                          onClick={() => {
                            setActivePartIndex(idx);
                            setAiTutorAnswer('');
                            setAiTutorQuiz([]);
                            setInlineAnswers({});
                            setQuizResultBanner(null);
                            if (currentUser && !currentUser.isIncognito) {
                              void saveLessonProgress(activeCourse.id, part.id, { silent: true });
                            }
                          }}
                          className="flex-1 text-left min-w-0 cursor-pointer disabled:opacity-50"
                        >
                          <div className="text-xs font-semibold text-slate-900 dark:text-white line-clamp-2">
                            {idx + 1}. {part.title}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-2">
                            <span>{part.durationMin || 15} daq</span>
                            {locked && <span>· Qulflangan</span>}
                          </div>
                        </button>
                      </div>
                    );
                  })}
                </div>
              </aside>
            )}

            {/* Right Main Theater Player + Tabs */}
            <div className={showSyllabusSidebar ? 'lg:col-span-8 space-y-5' : 'lg:col-span-12 space-y-5'}>
              {!isEnrolledInCourse(activeCourse) && !currentLessonPart.isPreviewFree ? (
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center space-y-4">
                  <Lock className="w-10 h-10 text-amber-500 mx-auto" />
                  <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                    Ushbu dars yopiq
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 max-w-md mx-auto">
                    To&apos;liq darslarni tomosha qilish uchun kursga yozilish tugmasini bosing.
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleEnrollOrRequest(activeCourse)}
                    className="px-5 py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
                  >
                    Kursga yozilish
                  </button>
                </div>
              ) : (
                <>
                  {/* Video Player Box */}
                  <div
                    ref={playerContainerRef}
                    className="bg-slate-950 rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 shadow-lg"
                  >
                    {(() => {
                      const ytEmbed = extractYouTubeEmbedUrl(currentLessonPart.videoUrl);
                      const maxW =
                        viewerSizePreset === 'sm'
                          ? 'max-w-lg mx-auto'
                          : viewerSizePreset === 'md'
                          ? 'max-w-2xl mx-auto'
                          : 'w-full';

                      return (
                        <div className={`aspect-video bg-black ${maxW}`}>
                          {ytEmbed ? (
                            <iframe
                              src={ytEmbed}
                              title={currentLessonPart.title}
                              className="w-full h-full"
                              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                              allowFullScreen
                            />
                          ) : currentLessonPart.videoUrl ? (
                            <video
                              ref={videoRef}
                              key={currentLessonPart.id}
                              src={currentLessonPart.videoUrl}
                              controls
                              onLoadedMetadata={() => {
                                const v = videoRef.current;
                                if (!v) return;
                                v.playbackRate = playbackSpeed;
                                const prog = getUserCourseProgress(activeCourse);
                                if (
                                  prog.lastLessonId === currentLessonPart.id &&
                                  prog.lastPositionSec > 3 &&
                                  prog.lastPositionSec < (v.duration || 99999) - 3
                                ) {
                                  v.currentTime = prog.lastPositionSec;
                                }
                              }}
                              onTimeUpdate={() => {
                                const v = videoRef.current;
                                if (!v || !currentUser || currentUser.isIncognito) return;
                                const cur = Math.floor(v.currentTime);
                                if (Math.abs(cur - lastSavedPosRef.current) >= 8) {
                                  lastSavedPosRef.current = cur;
                                  void saveLessonProgress(activeCourse.id, currentLessonPart.id, {
                                    lastPositionSec: cur,
                                    silent: true,
                                  });
                                }
                              }}
                              onPause={() => {
                                const v = videoRef.current;
                                if (!v || !currentUser || currentUser.isIncognito) return;
                                void saveLessonProgress(activeCourse.id, currentLessonPart.id, {
                                  lastPositionSec: Math.floor(v.currentTime),
                                  silent: true,
                                });
                              }}
                              onEnded={() => {
                                if (currentUser && !currentUser.isIncognito) {
                                  void saveLessonProgress(activeCourse.id, currentLessonPart.id, {
                                    completed: true,
                                    lastPositionSec: 0,
                                  });
                                }
                              }}
                              className="w-full h-full"
                            />
                          ) : (
                            <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center text-white space-y-3">
                              <Video className="w-10 h-10 text-indigo-400" />
                              <div className="text-sm font-semibold">
                                Bu dars matnli konspekt va test shaklida taqdim etilgan
                              </div>
                              <a
                                href={OFFICIAL_YOUTUBE_URL}
                                target="_blank"
                                rel="noreferrer"
                                className="px-4 py-2 rounded-xl bg-rose-600 text-xs font-semibold inline-flex items-center gap-1.5"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                                <span>KITEST YouTube kanali</span>
                              </a>
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {/* Theater Control Strip */}
                    <div className="px-4 py-2.5 bg-slate-900 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-200">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={activePartIndex <= 0}
                          onClick={() => setActivePartIndex((i) => Math.max(0, i - 1))}
                          className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <ArrowLeft className="w-3.5 h-3.5" />
                          <span>Oldingi dars</span>
                        </button>
                        <button
                          type="button"
                          disabled={activePartIndex >= activeCourse.lessons.length - 1}
                          onClick={() =>
                            setActivePartIndex((i) =>
                              Math.min(activeCourse.lessons.length - 1, i + 1)
                            )
                          }
                          className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <span>Keyingi dars</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <label className="inline-flex items-center gap-1.5 text-slate-300">
                          <span>Tezlik:</span>
                          <select
                            value={playbackSpeed}
                            onChange={(e) => setPlaybackSpeed(Number(e.target.value))}
                            className="px-2 py-1 rounded bg-slate-800 border border-slate-700 text-white font-mono"
                          >
                            {[0.5, 0.75, 1, 1.25, 1.5, 2].map((sp) => (
                              <option key={sp} value={sp}>
                                {sp}x
                              </option>
                            ))}
                          </select>
                        </label>

                        <button
                          type="button"
                          onClick={() => setShowSubtitles((s) => !s)}
                          className={`px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1 cursor-pointer ${
                            showSubtitles ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-300'
                          }`}
                        >
                          <Subtitles className="w-3.5 h-3.5" />
                          <span>Subtitrlar</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            const el = playerContainerRef.current;
                            if (el?.requestFullscreen) {
                              void el.requestFullscreen().catch(() => {});
                            }
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Maximize2 className="w-3.5 h-3.5" />
                          <span>To&apos;liq ekran</span>
                        </button>
                      </div>
                    </div>

                    {showSubtitles && (
                      <div className="px-4 py-3 bg-slate-950 border-t border-slate-800 text-xs text-slate-200 leading-relaxed">
                        <span className="font-semibold text-indigo-400 mr-2">Subtitrlar:</span>
                        {currentLessonPart.subtitlesText ||
                          currentLessonPart.authorMessage ||
                          "Ushbu dars uchun qo'shimcha subtitr matni hali kiritilmagan. AI Ustozdan konspekt so'rashingiz mumkin."}
                      </div>
                    )}
                  </div>

                  {/* Theater Content Tabs */}
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm">
                    <div className="px-4 pt-3 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2 overflow-x-auto">
                      {[
                        { id: 'notes' as TheaterTab, label: 'Konspekt va Materiallar' },
                        { id: 'ai_tutor' as TheaterTab, label: 'AI Ustoz Yordamchi' },
                        { id: 'quiz' as TheaterTab, label: 'Dars Testi' },
                        {
                          id: 'comments' as TheaterTab,
                          label: `Savol-Javob (${activeCourse.comments.length})`,
                        },
                      ].map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setTheaterTab(t.id)}
                          className={`px-4 py-2.5 text-xs font-semibold whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
                            theaterTab === t.id
                              ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
                              : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          {t.label}
                        </button>
                      ))}
                    </div>

                    <div className="p-6">
                      {/* TAB 1: NOTES & MATERIALS */}
                      {theaterTab === 'notes' && (
                        <div className="space-y-5">
                          <div className="space-y-2">
                            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                              Dars konspekti va ustoz izohi
                            </h3>
                            <p className="text-sm text-slate-600 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                              {currentLessonPart.authorMessage ||
                                activeCourse.description ||
                                "Dars mazmuni bo'yicha asosiy fikrlarni AI Ustoz yordamida konspekt qilib olishingiz mumkin."}
                            </p>
                          </div>

                          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
                            <div className="flex items-center justify-between">
                              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                Yuklab olinadigan materiallar
                              </h4>
                              <button
                                type="button"
                                onClick={() => {
                                  const text = `${activeCourse.title}\n${currentLessonPart.title}\n\n${currentLessonPart.authorMessage || activeCourse.description || ''}\n`;
                                  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
                                  const url = URL.createObjectURL(blob);
                                  const a = document.createElement('a');
                                  a.href = url;
                                  a.download = `${currentLessonPart.title.slice(0, 30)}.txt`;
                                  a.click();
                                  URL.revokeObjectURL(url);
                                }}
                                className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Download className="w-3.5 h-3.5" />
                                <span>Konspektni yuklab olish (.txt)</span>
                              </button>
                            </div>

                            {Array.isArray(currentLessonPart.materials) &&
                            currentLessonPart.materials.length > 0 ? (
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                {currentLessonPart.materials.map((m) => (
                                  <a
                                    key={m.id}
                                    href={m.url}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-indigo-400 flex items-center justify-between gap-2 text-xs"
                                  >
                                    <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                                      {m.title}
                                    </span>
                                    <ExternalLink className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                                  </a>
                                ))}
                              </div>
                            ) : (
                              <p className="text-xs text-slate-500 dark:text-slate-400">
                                Ustoz tomonidan qo&apos;shimcha fayl biriktirilmagan. Yuqoridagi tugma orqali dars matnini yuklab olishingiz mumkin.
                              </p>
                            )}
                          </div>
                        </div>
                      )}

                      {/* TAB 2: EMBEDDED AI TUTOR */}
                      {theaterTab === 'ai_tutor' && (
                        <div className="space-y-4">
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div>
                              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                                <Sparkles className="w-4 h-4 text-indigo-600" />
                                <span>Darsga biriktirilgan AI Ustoz</span>
                              </h3>
                              <p className="text-xs text-slate-500 dark:text-slate-400">
                                Aynan &ldquo;{currentLessonPart.title}&rdquo; darsi asosida javob beradi.
                              </p>
                            </div>
                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                disabled={aiTutorBusy}
                                onClick={() => void handleRunAiTutor('summary')}
                                className="px-3 py-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-xs font-semibold hover:bg-indigo-100 cursor-pointer disabled:opacity-50"
                              >
                                Konspekt yaratish
                              </button>
                              <button
                                type="button"
                                disabled={aiTutorBusy}
                                onClick={() => void handleRunAiTutor('quiz')}
                                className="px-3 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-xs font-semibold hover:bg-emerald-100 cursor-pointer disabled:opacity-50"
                              >
                                Test tuzish (4 savol)
                              </button>
                              <button
                                type="button"
                                disabled={aiTutorBusy}
                                onClick={() => void handleRunAiTutor('explain')}
                                className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-200 cursor-pointer disabled:opacity-50"
                              >
                                Sodda tushuntirish
                              </button>
                            </div>
                          </div>

                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              void handleRunAiTutor('ask');
                            }}
                            className="flex gap-2"
                          >
                            <input
                              type="text"
                              value={aiTutorInput}
                              onChange={(e) => setAiTutorInput(e.target.value)}
                              placeholder="Shu dars bo'yicha istalgan savolingizni yozing..."
                              className="flex-1 px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs sm:text-sm text-slate-900 dark:text-white"
                            />
                            <button
                              type="submit"
                              disabled={aiTutorBusy || !aiTutorInput.trim()}
                              className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <Send className="w-3.5 h-3.5" />
                              <span>{aiTutorBusy ? 'O‘ylamoqda...' : "So'rash"}</span>
                            </button>
                          </form>

                          {aiTutorAnswer && (
                            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs sm:text-sm text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                              {aiTutorAnswer}
                            </div>
                          )}

                          {aiTutorQuiz.length > 0 && (
                            <div className="space-y-3">
                              {aiTutorQuiz.map((q, qIdx) => {
                                const chosen = aiQuizAnswers[qIdx];
                                const answered = chosen !== undefined;
                                return (
                                  <div
                                    key={qIdx}
                                    className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5"
                                  >
                                    <div className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white">
                                      {qIdx + 1}. {q.text}
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                      {q.options.map((opt, oIdx) => {
                                        const isCorr = oIdx === q.correctOptionIndex;
                                        const isSel = chosen === oIdx;
                                        let cls =
                                          'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200';
                                        if (answered) {
                                          if (isCorr) {
                                            cls =
                                              'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-500 text-emerald-800 dark:text-emerald-200 font-semibold';
                                          } else if (isSel) {
                                            cls =
                                              'bg-rose-50 dark:bg-rose-950/60 border-rose-500 text-rose-800 dark:text-rose-200';
                                          }
                                        }
                                        return (
                                          <button
                                            key={oIdx}
                                            type="button"
                                            onClick={() =>
                                              setAiQuizAnswers((p) => ({ ...p, [qIdx]: oIdx }))
                                            }
                                            className={`p-2.5 rounded-lg border text-left text-xs cursor-pointer ${cls}`}
                                          >
                                            {opt}
                                          </button>
                                        );
                                      })}
                                    </div>
                                    {answered && q.explanation && (
                                      <div className="text-xs text-slate-600 dark:text-slate-300 pt-1">
                                        Izoh: {q.explanation}
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}

                      {/* TAB 3: LESSON QUIZ & ATTACHED EXAM */}
                      {theaterTab === 'quiz' && (
                        <div className="space-y-5">
                          {(() => {
                            const targetTestId =
                              currentLessonPart.attachedTestId || activeCourse.attachedTestId;
                            const linkedTest = tests.find((t) => t.id === targetTestId);
                            const inlineQs = currentLessonPart.inlineQuestions || [];

                            return (
                              <>
                                {linkedTest && (
                                  <div className="p-4 rounded-xl bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800 flex flex-wrap items-center justify-between gap-3">
                                    <div>
                                      <div className="text-xs font-semibold text-indigo-700 dark:text-indigo-300">
                                        Biriktirilgan CHSB / Amaliy Test
                                      </div>
                                      <div className="text-sm font-bold text-slate-900 dark:text-white">
                                        {linkedTest.title} ({linkedTest.questions.length} savol)
                                      </div>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => onSelectTest(linkedTest)}
                                      className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                                    >
                                      <span>Testni Boshlash</span>
                                      <ArrowRight className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                )}

                                {inlineQs.length > 0 ? (
                                  <div className="space-y-4">
                                    {inlineQs.map((q, qIdx) => {
                                      const chosen = inlineAnswers[q.id];
                                      const answered = chosen !== undefined;
                                      return (
                                        <div
                                          key={q.id || qIdx}
                                          className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3"
                                        >
                                          <div className="text-sm font-semibold text-slate-900 dark:text-white">
                                            {qIdx + 1}. {q.text}
                                          </div>
                                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                            {q.options.map((opt, oIdx) => {
                                              const isCorr = oIdx === q.correctOptionIndex;
                                              const isSel = chosen === oIdx;
                                              let st =
                                                'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200';
                                              if (answered) {
                                                if (isCorr) {
                                                  st =
                                                    'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-500 text-emerald-800 dark:text-emerald-200 font-semibold';
                                                } else if (isSel) {
                                                  st =
                                                    'bg-rose-50 dark:bg-rose-950/60 border-rose-500 text-rose-800 dark:text-rose-200';
                                                }
                                              }
                                              return (
                                                <button
                                                  key={oIdx}
                                                  type="button"
                                                  onClick={() => {
                                                    playKitestSound(
                                                      isCorr ? 'success' : 'warning',
                                                      soundEnabled
                                                    );
                                                    setInlineAnswers((p) => ({
                                                      ...p,
                                                      [q.id]: oIdx,
                                                    }));
                                                  }}
                                                  className={`p-3 rounded-xl border text-left text-xs flex items-center justify-between gap-2 cursor-pointer ${st}`}
                                                >
                                                  <span>
                                                    {String.fromCharCode(65 + oIdx)}. {opt}
                                                  </span>
                                                  {answered && isCorr && (
                                                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                                                  )}
                                                  {answered && isSel && !isCorr && (
                                                    <XCircle className="w-4 h-4 text-rose-600 shrink-0" />
                                                  )}
                                                </button>
                                              );
                                            })}
                                          </div>
                                          {answered && q.explanation && (
                                            <div className="text-xs text-slate-600 dark:text-slate-300">
                                              Izoh: {q.explanation}
                                            </div>
                                          )}
                                        </div>
                                      );
                                    })}

                                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                                      <div className="text-xs font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
                                        To&apos;g&apos;ri javoblar:{' '}
                                        {
                                          inlineQs.filter(
                                            (q) => inlineAnswers[q.id] === q.correctOptionIndex
                                          ).length
                                        }{' '}
                                        / {inlineQs.length}
                                      </div>
                                      <button
                                        type="button"
                                        disabled={isSubmittingQuiz}
                                        onClick={async () => {
                                          if (!currentUser || currentUser.isIncognito) {
                                            onRequireLogin();
                                            return;
                                          }
                                          const correctQ = inlineQs.filter(
                                            (q) => inlineAnswers[q.id] === q.correctOptionIndex
                                          ).length;
                                          setIsSubmittingQuiz(true);
                                          try {
                                            const headers = await getKitestAuthHeaders({
                                              'Content-Type': 'application/json',
                                            });
                                            const res = await fetch(
                                              `/api/courses/${encodeURIComponent(activeCourse.id)}/complete-quiz`,
                                              {
                                                method: 'POST',
                                                headers,
                                                body: JSON.stringify({
                                                  userId: currentUser.id,
                                                  partId: currentLessonPart.id,
                                                  correctCount: correctQ,
                                                  totalQuestions: inlineQs.length,
                                                }),
                                              }
                                            );
                                            const data = await res.json();
                                            if (res.ok && data.success) {
                                              playKitestSound('victory', soundEnabled);
                                              setQuizResultBanner({
                                                earnedPoints: Number(
                                                  data.addedPoints ?? data.earnedPoints ?? 0
                                                ),
                                                earnedCoins: Number(
                                                  data.addedCoins ?? data.earnedCoins ?? 0
                                                ),
                                                earnedStars: Number(
                                                  data.addedStars ?? data.earnedStars ?? 0
                                                ),
                                                percentage: Number(
                                                  data.completionPercent ?? data.percentage ?? 100
                                                ),
                                                multiplier: Number(data.multiplier || 1),
                                              });
                                              await saveLessonProgress(
                                                activeCourse.id,
                                                currentLessonPart.id,
                                                { completed: true }
                                              );
                                              if (data.user && onUpdateUser) {
                                                onUpdateUser(data.user);
                                              }
                                              await onRefreshState();
                                            }
                                          } finally {
                                            setIsSubmittingQuiz(false);
                                          }
                                        }}
                                        className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                                      >
                                        {isSubmittingQuiz
                                          ? 'Baholanmoqda...'
                                          : 'Testni yakunlash va ball olish'}
                                      </button>
                                    </div>

                                    {quizResultBanner && (
                                      <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold text-emerald-800 dark:text-emerald-200">
                                        Yakunlandi ({quizResultBanner.percentage}%): +
                                        {quizResultBanner.earnedPoints} ball · +
                                        {quizResultBanner.earnedCoins} coin · +
                                        {quizResultBanner.earnedStars} yulduz qo&apos;shildi!
                                      </div>
                                    )}
                                  </div>
                                ) : (
                                  !linkedTest && (
                                    <div className="text-center py-6 space-y-3">
                                      <p className="text-xs text-slate-500 dark:text-slate-400">
                                        Bu darsda tayyor ichki test yo&apos;q. AI Ustoz yordamida darhol 4 ta savol tuzishingiz mumkin!
                                      </p>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setTheaterTab('ai_tutor');
                                          void handleRunAiTutor('quiz');
                                        }}
                                        className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
                                      >
                                        AI Ustozdan test tuzish
                                      </button>
                                    </div>
                                  )
                                )}
                              </>
                            );
                          })()}
                        </div>
                      )}

                      {/* TAB 4: COMMENTS */}
                      {theaterTab === 'comments' && (
                        <div className="space-y-4">
                          <form onSubmit={handlePostComment} className="flex gap-2">
                            <input
                              type="text"
                              value={commentText}
                              onChange={(e) => setCommentText(e.target.value)}
                              placeholder="Dars bo'yicha fikr yoki savol qoldiring..."
                              className="flex-1 px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs sm:text-sm text-slate-900 dark:text-white"
                            />
                            <button
                              type="submit"
                              disabled={isPostingComment || !commentText.trim()}
                              className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white text-xs font-semibold cursor-pointer"
                            >
                              Yuborish
                            </button>
                          </form>
                          <div className="space-y-2.5 max-h-72 overflow-y-auto">
                            {activeCourse.comments.length === 0 ? (
                              <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-4">
                                Hali izohlar yo&apos;q. Birinchi bo&apos;lib yozing!
                              </p>
                            ) : (
                              activeCourse.comments.map((c, idx) => (
                                <div
                                  key={c.id || idx}
                                  className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800 space-y-1"
                                >
                                  <div className="text-xs font-semibold text-slate-900 dark:text-white">
                                    {c.userName}{' '}
                                    <span className="font-normal text-slate-500">
                                      · @{c.username}
                                    </span>
                                  </div>
                                  <p className="text-xs text-slate-700 dark:text-slate-300">
                                    {c.text}
                                  </p>
                                </div>
                              ))
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 4. STUDENT DASHBOARD (O'QUVCHI KABINETI)                              */}
      {/* ===================================================================== */}
      {viewMode === 'student_dashboard' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5">
              <div className="text-xs text-slate-500 dark:text-slate-400">Mening kurslarim</div>
              <div className="text-2xl font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
                {studentMetrics.started.length}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5">
              <div className="text-xs text-slate-500 dark:text-slate-400">O&apos;rtacha progress</div>
              <div className="text-2xl font-bold text-indigo-600 dark:text-indigo-400 mt-1 tabular-nums">
                {studentMetrics.avgPct}%
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5">
              <div className="text-xs text-slate-500 dark:text-slate-400">Tugatilgan darslar</div>
              <div className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-1 tabular-nums">
                {studentMetrics.totalDoneLessons}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5">
              <div className="text-xs text-slate-500 dark:text-slate-400">Sertifikatlarim</div>
              <div className="text-2xl font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
                {userCertificates.length}
              </div>
            </div>
          </div>

          {/* My Enrolled / Active Courses */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              O&apos;rganish jarayoni va kurslarim
            </h2>
            {studentMetrics.started.length === 0 ? (
              <div className="py-8 text-center space-y-3">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Siz hali birorta video darsni boshlamagansiz.
                </p>
                <button
                  type="button"
                  onClick={() => setViewMode('home')}
                  className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
                >
                  Kurslarni ko&apos;rish
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {studentMetrics.started.map(({ course, progress }) => (
                  <div
                    key={course.id}
                    className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {course.subject} · {progress.completedIds.length}/{course.lessons.length} dars
                        </div>
                        <h3 className="text-sm font-bold text-slate-900 dark:text-white mt-0.5">
                          {course.title}
                        </h3>
                      </div>
                      <span className="text-sm font-bold text-indigo-600 dark:text-indigo-400 tabular-nums">
                        {progress.percent}%
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        style={{ width: `${progress.percent}%` }}
                        className="h-full bg-indigo-600"
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleEnterTheater(course)}
                        className="px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
                      >
                        Davom ettirish
                      </button>
                      {course.certificateEnabled !== false && progress.percent >= 80 && (
                        <button
                          type="button"
                          onClick={() => void handleClaimCertificate(course)}
                          className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Award className="w-3.5 h-3.5" />
                          <span>
                            {progress.certificateSerial
                              ? `Sertifikat: ${progress.certificateSerial}`
                              : 'Sertifikat olish'}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Certificates & Learning History */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Mening Sertifikatlarim ({userCertificates.length})
              </h2>
              {userCertificates.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Kursning kamida 80% qismini tugatib, rasmiy bitiruv sertifikatini qo&apos;lga kiriting.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {userCertificates.map((cert) => (
                    <div
                      key={cert.id}
                      className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {cert.title}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                          {cert.serialNumber} · {new Date(cert.purchasedAt).toLocaleDateString()}
                        </div>
                      </div>
                      <Award className="w-5 h-5 text-emerald-600 shrink-0" />
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                O&apos;quv tarixi
              </h2>
              {studentMetrics.history.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Dars ko&apos;rish tarixingiz shu yerda saqlanadi.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {studentMetrics.history.map(({ course, progress }) => (
                    <div key={course.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                        {course.title}
                      </span>
                      <span className="text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                        {progress.percent}% · {new Date(progress.updatedAt).toLocaleDateString()}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 5. ADMIN / INSTRUCTOR PANEL                                           */}
      {/* ===================================================================== */}
      {viewMode === 'admin_studio' && (
        <div className="space-y-6">
          {!isCreatorOrAdmin ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 max-w-xl mx-auto space-y-4">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                Ustozlik va Kurs Yaratish Ruxsati
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Video kurslarni qo&apos;shish va boshqarish uchun Ustoz yoki Admin maqomi kerak. Bosh Adminga so&apos;rov yuboring:
              </p>
              <textarea
                rows={3}
                value={requestNote}
                onChange={(e) => setRequestNote(e.target.value)}
                placeholder="Qaysi fanlardan video kurslar qo'shmoqchisiz?"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white"
              />
              <button
                type="button"
                disabled={isRequestingCreator}
                onClick={async () => {
                  if (!currentUser) {
                    onRequireLogin();
                    return;
                  }
                  setIsRequestingCreator(true);
                  try {
                    const headers = await getKitestAuthHeaders({ 'Content-Type': 'application/json' });
                    const res = await fetch('/api/creator-requests', {
                      method: 'POST',
                      headers,
                      body: JSON.stringify({
                        userId: currentUser.id,
                        note: requestNote.trim() || 'Video kurs yaratish ruxsati',
                      }),
                    });
                    const data = await res.json();
                    setStatusBanner({
                      type: res.ok ? 'ok' : 'err',
                      text: data.message || data.error || "So'rov yuborildi.",
                    });
                  } finally {
                    setIsRequestingCreator(false);
                  }
                }}
                className="px-5 py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
              >
                {isRequestingCreator ? 'Yuborilmoqda...' : "So'rov yuborish"}
              </button>
            </div>
          ) : (
            <>
              {/* Studio Tabs & AI Course Builder Bar */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-2">
                  {[
                    { id: 'courses' as AdminSubTab, label: `Kurslar (${courses.length})` },
                    {
                      id: 'editor' as AdminSubTab,
                      label: editingCourseId ? 'Kursni Tahrirlash' : '+ Yangi Kurs',
                    },
                    { id: 'students' as AdminSubTab, label: "O'quvchilar va Sertifikatlar" },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setAdminSubTab(tab.id)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                        adminSubTab === tab.id
                          ? 'bg-slate-900 dark:bg-indigo-600 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {onOpenAiCourseCreator && (
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={aiCoursePrompt}
                      onChange={(e) => setAiCoursePrompt(e.target.value)}
                      placeholder="AI kurs mavzusi (masalan: Python OOP)..."
                      className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white w-56"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        onOpenAiCourseCreator(
                          `KITEST Video Academy uchun "${aiCoursePrompt.trim() || 'Zamonaviy dasturlash'}" mavzusida 4 qismli to'liq video kurs, konspektlar va testlar yarat`
                        )
                      }
                      className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>AI Kurs Yarat</span>
                    </button>
                  </div>
                )}
              </div>

              {/* SUBTAB 1: COURSES MANAGEMENT */}
              {adminSubTab === 'courses' && (
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {courses.map((c) => (
                      <div
                        key={c.id}
                        className="p-4 flex flex-wrap items-center justify-between gap-4"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                            {c.title}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                            {c.subject} · {c.lessons.length} ta dars · {(c.enrolledUserIds || []).length} o&apos;quvchi · {c.viewsCount || 0} ko&apos;rish
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleOpenCourseOverview(c)}
                            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                          >
                            Ko&apos;rish
                          </button>
                          <button
                            type="button"
                            onClick={() => openCourseInEditor(c)}
                            className="px-3 py-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-xs font-semibold cursor-pointer"
                          >
                            Tahrirlash
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteCourse(c.id)}
                            className="p-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 text-rose-600 cursor-pointer"
                            title="O'chirish"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* SUBTAB 2: COURSE EDITOR */}
              {adminSubTab === 'editor' && (
                <form
                  onSubmit={handleSaveCourse}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-6"
                >
                  <div className="flex items-center justify-between">
                    <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                      {editingCourseId ? 'Kursni Tahrirlash' : 'Yangi Video Kurs Yaratish'}
                    </h2>
                    {editingCourseId && (
                      <button
                        type="button"
                        onClick={resetEditor}
                        className="text-xs font-semibold text-indigo-600 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Yangi kursga o&apos;tish</span>
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    <input
                      type="text"
                      required
                      value={courseTitle}
                      onChange={(e) => setCourseTitle(e.target.value)}
                      placeholder="Kurs nomi *"
                      className="px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs sm:text-sm text-slate-900 dark:text-white"
                    />
                    <select
                      value={courseSubject}
                      onChange={(e) => setCourseSubject(e.target.value)}
                      className="px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs sm:text-sm text-slate-900 dark:text-white"
                    >
                      {SUBJECT_OPTIONS.filter((s) => s !== 'Barchasi').map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                    <select
                      value={courseLevel}
                      onChange={(e) => setCourseLevel(e.target.value as CourseItem['level'])}
                      className="px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs sm:text-sm text-slate-900 dark:text-white"
                    >
                      {LEVEL_OPTIONS.filter((l) => l !== 'Barchasi').map((l) => (
                        <option key={l} value={l}>
                          {l}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={courseDurationLabel}
                      onChange={(e) => setCourseDurationLabel(e.target.value)}
                      placeholder="Davomiyligi (masalan: 6 soat)"
                      className="px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs sm:text-sm text-slate-900 dark:text-white"
                    />
                    <input
                      type="text"
                      value={courseCoverUrl}
                      onChange={(e) => setCourseCoverUrl(e.target.value)}
                      placeholder="Muqova rasm URL (ixtiyoriy)"
                      className="px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs sm:text-sm text-slate-900 dark:text-white"
                    />
                    <select
                      value={courseAttachedTestId}
                      onChange={(e) => setCourseAttachedTestId(e.target.value)}
                      className="px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs sm:text-sm text-slate-900 dark:text-white"
                    >
                      <option value="">Yakuniy imtihon testi (ixtiyoriy)</option>
                      {tests.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.title} ({t.subject})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <textarea
                      rows={2}
                      value={courseDescription}
                      onChange={(e) => setCourseDescription(e.target.value)}
                      placeholder="Kurs haqida batafsil ma'lumot..."
                      className="px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs sm:text-sm text-slate-900 dark:text-white"
                    />
                    <textarea
                      rows={2}
                      value={courseInstructorBio}
                      onChange={(e) => setCourseInstructorBio(e.target.value)}
                      placeholder="O'qituvchi haqida qisqacha bio (ixtiyoriy)..."
                      className="px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs sm:text-sm text-slate-900 dark:text-white"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-6 text-xs text-slate-700 dark:text-slate-300">
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={courseIsFeatured}
                        onChange={(e) => setCourseIsFeatured(e.target.checked)}
                        className="w-4 h-4 accent-indigo-600"
                      />
                      <span>Tavsiya etilgan kurslar qatoriga chiqarish</span>
                    </label>
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={courseCertificateEnabled}
                        onChange={(e) => setCourseCertificateEnabled(e.target.checked)}
                        className="w-4 h-4 accent-indigo-600"
                      />
                      <span>Bitiruv sertifikati berilsin (80%+)</span>
                    </label>
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={courseRequiresApproval}
                        onChange={(e) => setCourseRequiresApproval(e.target.checked)}
                        className="w-4 h-4 accent-indigo-600"
                      />
                      <span>Faqat Admin tasdig&apos;i bilan kirish</span>
                    </label>
                  </div>

                  {/* Lesson Parts Strip */}
                  <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2">
                        {builderLessons.map((l, idx) => (
                          <button
                            key={l.id}
                            type="button"
                            onClick={() => setActiveBuilderPartIdx(idx)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                              idx === activeBuilderPartIdx
                                ? 'bg-indigo-600 text-white'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            {idx + 1}-dars
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => {
                            const nextIdx = builderLessons.length;
                            setBuilderLessons((p) => [...p, createEmptyLessonPart(nextIdx + 1)]);
                            setActiveBuilderPartIdx(nextIdx);
                          }}
                          className="px-3 py-1.5 rounded-lg border border-dashed border-indigo-400 text-indigo-600 dark:text-indigo-400 text-xs font-semibold cursor-pointer"
                        >
                          + Dars qo&apos;shish
                        </button>
                      </div>
                      {builderLessons.length > 1 && (
                        <button
                          type="button"
                          onClick={() => {
                            setBuilderLessons((p) => p.filter((_, i) => i !== activeBuilderPartIdx));
                            setActiveBuilderPartIdx(Math.max(0, activeBuilderPartIdx - 1));
                          }}
                          className="text-xs text-rose-600 font-semibold cursor-pointer"
                        >
                          Joriy darsni o&apos;chirish
                        </button>
                      )}
                    </div>

                    {activeBuilderPart && (
                      <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-4">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <input
                            type="text"
                            value={activeBuilderPart.moduleTitle || ''}
                            onChange={(e) =>
                              updateActiveBuilderPart({ moduleTitle: e.target.value })
                            }
                            placeholder="Bo'lim / Modul nomi (masalan: 1-Modul)"
                            className="px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white"
                          />
                          <input
                            type="text"
                            value={activeBuilderPart.title}
                            onChange={(e) => updateActiveBuilderPart({ title: e.target.value })}
                            placeholder="Dars sarlavhasi *"
                            className="px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white"
                          />
                          <input
                            type="number"
                            min={1}
                            value={activeBuilderPart.durationMin || 15}
                            onChange={(e) =>
                              updateActiveBuilderPart({ durationMin: Number(e.target.value) || 15 })
                            }
                            placeholder="Davomiyligi (daq)"
                            className="px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white"
                          />
                        </div>

                        <div className="flex flex-col sm:flex-row gap-2">
                          <input
                            type="text"
                            value={activeBuilderPart.videoUrl}
                            onChange={(e) => updateActiveBuilderPart({ videoUrl: e.target.value })}
                            placeholder="YouTube yoki MP4 video havolasi..."
                            className="flex-1 px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white"
                          />
                          <input
                            ref={videoFileInputRef}
                            type="file"
                            accept="video/*"
                            className="hidden"
                            onChange={handleVideoFileUpload}
                          />
                          <button
                            type="button"
                            onClick={() => videoFileInputRef.current?.click()}
                            className="px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Upload className="w-3.5 h-3.5" />
                            <span>Video yuklash</span>
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <textarea
                            rows={2}
                            value={activeBuilderPart.authorMessage}
                            onChange={(e) =>
                              updateActiveBuilderPart({ authorMessage: e.target.value })
                            }
                            placeholder="Dars konspekti va ustoz izohi..."
                            className="px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white"
                          />
                          <textarea
                            rows={2}
                            value={activeBuilderPart.subtitlesText || ''}
                            onChange={(e) =>
                              updateActiveBuilderPart({ subtitlesText: e.target.value })
                            }
                            placeholder="Subtitrlar matni (ixtiyoriy)..."
                            className="px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white"
                          />
                        </div>

                        {/* Lesson Downloadable Materials Builder */}
                        <div className="space-y-2">
                          <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                            Yuklab olinadigan materiallar ({activeBuilderPart.materials?.length || 0})
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <input
                              type="text"
                              value={newMatTitle}
                              onChange={(e) => setNewMatTitle(e.target.value)}
                              placeholder="Material nomi (masalan: PDF Qo'llanma)"
                              className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs flex-1 min-w-[160px]"
                            />
                            <input
                              type="text"
                              value={newMatUrl}
                              onChange={(e) => setNewMatUrl(e.target.value)}
                              placeholder="Havola (https://...)"
                              className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs flex-1 min-w-[180px]"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                if (!newMatTitle.trim() || !newMatUrl.trim()) return;
                                const next: CourseMaterialItem = {
                                  id: `mat_${Date.now()}`,
                                  title: newMatTitle.trim(),
                                  url: newMatUrl.trim(),
                                  type: newMatType,
                                };
                                updateActiveBuilderPart({
                                  materials: [...(activeBuilderPart.materials || []), next],
                                });
                                setNewMatTitle('');
                                setNewMatUrl('');
                              }}
                              className="px-3 py-1.5 rounded-lg bg-slate-800 text-white text-xs font-semibold cursor-pointer"
                            >
                              + Qo&apos;shish
                            </button>
                          </div>
                          {activeBuilderPart.materials?.map((m) => (
                            <div key={m.id} className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
                              <span>
                                {m.title} — {m.url}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  updateActiveBuilderPart({
                                    materials: (activeBuilderPart.materials || []).filter(
                                      (x) => x.id !== m.id
                                    ),
                                  })
                                }
                                className="text-rose-600 cursor-pointer"
                              >
                                O&apos;chirish
                              </button>
                            </div>
                          ))}
                        </div>

                        {/* Inline Questions Builder */}
                        <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                          <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                            Dars ichki test savollari ({activeBuilderPart.inlineQuestions?.length || 0})
                          </div>
                          <input
                            type="text"
                            value={newQText}
                            onChange={(e) => setNewQText(e.target.value)}
                            placeholder="Savol matni..."
                            className="w-full px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs"
                          />
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {newQOpts.map((opt, oIdx) => (
                              <div key={oIdx} className="flex items-center gap-2">
                                <input
                                  type="radio"
                                  name="crs_inline_corr"
                                  checked={newQCorrect === oIdx}
                                  onChange={() => setNewQCorrect(oIdx)}
                                  className="accent-indigo-600"
                                />
                                <input
                                  type="text"
                                  value={opt}
                                  onChange={(e) =>
                                    setNewQOpts((p) => p.map((x, i) => (i === oIdx ? e.target.value : x)))
                                  }
                                  placeholder={`Variant ${String.fromCharCode(65 + oIdx)}`}
                                  className="flex-1 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs"
                                />
                              </div>
                            ))}
                          </div>
                          <div className="flex gap-2">
                            <input
                              type="text"
                              value={newQExplanation}
                              onChange={(e) => setNewQExplanation(e.target.value)}
                              placeholder="Izoh (ixtiyoriy)"
                              className="flex-1 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                if (!newQText.trim()) return;
                                const opts = newQOpts.map((o) => o.trim()).filter(Boolean);
                                if (opts.length < 2) return;
                                const q: QuizQuestion = {
                                  id: `iq_${Date.now()}`,
                                  text: newQText.trim(),
                                  options: opts,
                                  correctOptionIndex: Math.min(newQCorrect, opts.length - 1),
                                  explanation: newQExplanation.trim(),
                                  points: 10,
                                };
                                updateActiveBuilderPart({
                                  inlineQuestions: [...(activeBuilderPart.inlineQuestions || []), q],
                                });
                                setNewQText('');
                                setNewQOpts(['', '', '', '']);
                                setNewQCorrect(0);
                                setNewQExplanation('');
                              }}
                              className="px-3.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold cursor-pointer"
                            >
                              + Savol qo&apos;shish
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={isSavingCourse}
                      className="px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {isSavingCourse
                        ? 'Saqlanmoqda...'
                        : editingCourseId
                        ? 'O‘zgarishlarni Saqlash'
                        : 'Kursni Chop Etish'}
                    </button>
                  </div>
                </form>
              )}

              {/* SUBTAB 3: STUDENTS, APPROVALS & CERTIFICATES */}
              {adminSubTab === 'students' && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                      Kursga yozilish so&apos;rovlari
                    </h3>
                    {(() => {
                      const pendingRows: Array<{ course: CourseItem; uid: string }> = [];
                      courses.forEach((c) => {
                        getPendingList(c).forEach((uid) => pendingRows.push({ course: c, uid }));
                      });
                      if (pendingRows.length === 0) {
                        return (
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            Tasdiqlashni kutayotgan so&apos;rovlar hozircha yo&apos;q.
                          </p>
                        );
                      }
                      return (
                        <div className="space-y-2.5">
                          {pendingRows.map(({ course, uid }) => (
                            <div
                              key={`${course.id}_${uid}`}
                              className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 text-xs"
                            >
                              <div className="min-w-0">
                                <div className="font-semibold text-slate-900 dark:text-white truncate">
                                  {course.title}
                                </div>
                                <div className="text-slate-500 font-mono">User ID: {uid}</div>
                              </div>
                              <div className="flex gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => void handleApproveEnrollment(course.id, uid, true)}
                                  className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold cursor-pointer"
                                >
                                  Tasdiqlash
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleApproveEnrollment(course.id, uid, false)}
                                  className="px-3 py-1.5 rounded-lg bg-rose-600 text-white font-semibold cursor-pointer"
                                >
                                  Rad etish
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      );
                    })()}
                  </div>

                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                      Kurslar bo&apos;yicha statistika
                    </h3>
                    <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                      {courses.map((c) => {
                        const activeLearners = Object.keys(c.progressMap || {}).length;
                        const completedCount = (c.completedUserIds || []).length;
                        return (
                          <div key={c.id} className="py-3 flex items-center justify-between gap-2">
                            <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                              {c.title}
                            </span>
                            <span className="text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                              {activeLearners} faol · {completedCount} bitirgan
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
};
