import { memo } from "react";
import { CSS } from "@dnd-kit/utilities";
import { useSortable } from "@dnd-kit/sortable";

import QuestionCard from "./QuestionCard";
import type { Question } from "../../types/builder";

interface Props {
  question: Question;
  questions?: Pick<
    Question,
    "id" | "title" | "type" | "options" | "compositeFields"
  >[];
  questionChoicesKey: string;
}

function SortableQuestion(props: Props) {
  const { question, questions = [] } = props;
  const { attributes, listeners, setNodeRef, transform, transition } =
    useSortable({
      id: question.id,
    });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <div ref={setNodeRef} style={style}>
      <QuestionCard
        question={question}
        questions={questions}
        dragHandle={{
          ...attributes,
          ...listeners,
        }}
      />
    </div>
  );
}

export default memo(
  SortableQuestion,
  (previous, next) =>
    previous.question === next.question &&
    previous.questionChoicesKey === next.questionChoicesKey,
);
