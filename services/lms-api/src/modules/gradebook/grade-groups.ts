/**
 * Chia một lần truy vấn điểm (mọi khóa) về từng khóa theo đầu điểm — thay cho một truy vấn điểm cho mỗi khóa
 * trong bảng điểm toàn khóa và thống kê giảng dạy.
 */
export function groupGradesByCourse<G extends { assessment_id: string }>(
  grades: G[],
  assessments: Array<{ id: string; course_id: string }>,
): Map<string, G[]> {
  const courseOf = new Map(assessments.map((a) => [a.id, a.course_id]));
  const byCourse = new Map<string, G[]>();
  for (const grade of grades) {
    const courseId = courseOf.get(grade.assessment_id);
    if (!courseId) continue;
    const list = byCourse.get(courseId);
    if (list) list.push(grade);
    else byCourse.set(courseId, [grade]);
  }
  return byCourse;
}
