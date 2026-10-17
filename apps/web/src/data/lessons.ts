import { useEffect, useState } from "react";

import { api } from "../api";

export interface LessonSummary {
  id: string;
  course: string;
  title: string;
  build: string;
  step_count: number;
  step: number;
  done: boolean;
}

/** Where the learner is: the first lesson not done yet, with how far into it he got. */
export interface CurrentLesson {
  id: string;
  number: number;
  title: string;
  step: number;
  stepCount: number;
  done: number;
  total: number;
}

// CS101 has 15 lessons (docs/syllabus.md). Until the server answers, a new learner is at lesson 1, step 1.
const START: CurrentLesson = { id: "cs101-01", number: 1, title: "Which updates deserve a look?", step: 0, stepCount: 11, done: 0, total: 15 };

export function useCurrentLesson(): CurrentLesson {
  const [current, setCurrent] = useState<CurrentLesson>(START);
  useEffect(() => {
    let live = true;
    api<LessonSummary[]>("/api/lessons")
      .then((lessons) => {
        const course = lessons.filter((l) => l.course === "CS101");
        const next = course.find((l) => !l.done) ?? course[course.length - 1];
        if (!live || !next) return;
        setCurrent({
          id: next.id,
          number: course.indexOf(next) + 1,
          title: next.title,
          step: next.step,
          stepCount: next.step_count,
          done: course.filter((l) => l.done).length,
          total: Math.max(START.total, course.length),
        });
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  return current;
}
