function uniqueSources(sources) {
  const seen = new Set();
  return (Array.isArray(sources) ? sources : []).filter(source => {
    if (!source || typeof source.url !== 'string' || seen.has(source.url)) return false;
    seen.add(source.url);
    return true;
  });
}

export function buildLegalAssistantLessonContext(modules, moduleId, lessonIndex) {
  const safeModules = Array.isArray(modules) ? modules : [];
  const module = safeModules.find(item => item?.module_id === moduleId);
  const lessons = Array.isArray(module?.lessons) ? module.lessons : [];
  const lesson = Number.isInteger(lessonIndex) ? lessons[lessonIndex] : null;
  const sourceCatalog = uniqueSources(safeModules.flatMap(item => [
    ...(Array.isArray(item?.sources) ? item.sources : []),
    ...(Array.isArray(item?.lessons) ? item.lessons.flatMap(entry => Array.isArray(entry?.sources) ? entry.sources : []) : [])
  ]));
  if (!lesson) return {sources: [], sourceCatalog};

  const sources = uniqueSources([
    ...(Array.isArray(module?.sources) ? module.sources : []),
    ...(Array.isArray(lesson.sources) ? lesson.sources : [])
  ]);
  const commonMistakes = Array.isArray(lesson.common_mistakes)
    ? lesson.common_mistakes.map(item => ({it: item?.mistake_it || '', ar: item?.mistake_ar || ''}))
    : [];

  return {
    titleIt: [module?.title_it, lesson.heading_it || lesson.titleIt].filter(Boolean).join(' · '),
    titleAr: [module?.title_ar, lesson.heading_ar || lesson.titleAr].filter(Boolean).join(' · '),
    summaryIt: lesson.summaryIt || '',
    summaryAr: lesson.summaryAr || '',
    bodyIt: lesson.body_it || '',
    bodyAr: lesson.body_ar || '',
    coreIt: lesson.core_it || '',
    coreAr: lesson.core_ar || '',
    exampleIt: lesson.example_it || '',
    exampleAr: lesson.example_ar || '',
    pitfallIt: lesson.pitfall_it || '',
    pitfallAr: lesson.pitfall_ar || '',
    keyPoints: Array.isArray(lesson.key_points) ? lesson.key_points : [],
    commonMistakes,
    quickChecks: Array.isArray(lesson.quickChecks) ? lesson.quickChecks : [],
    trapWords: Array.isArray(lesson.trap_words) ? lesson.trap_words : [],
    numbers: Array.isArray(lesson.numbers) ? lesson.numbers : [],
    sources,
    sourceCatalog
  };
}
