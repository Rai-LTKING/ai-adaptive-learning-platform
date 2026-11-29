from app.tutor.service import lesson_scoped_query

TITLE = "Python cơ bản: biến và kiểu dữ liệu"


def test_generic_questions_about_the_open_lesson_get_its_title():
    for q in ("Cho mình một ví dụ minh họa", "Tóm tắt nội dung trong 5 ý", "Giải thích khái niệm chính của bài này", "Những lỗi thường gặp là gì?"):
        assert lesson_scoped_query(q, TITLE) == f'{q} (bài "{TITLE}")'


def test_specific_or_off_topic_questions_are_left_alone():
    assert lesson_scoped_query("Thủ đô của Pháp là gì?", TITLE) == "Thủ đô của Pháp là gì?"
    assert lesson_scoped_query("Vì sao 0.1 + 0.2 không bằng 0.3?", TITLE) == "Vì sao 0.1 + 0.2 không bằng 0.3?"
    already = f'Tóm tắt bài "{TITLE}"'
    assert lesson_scoped_query(already, TITLE) == already
    assert lesson_scoped_query("Tóm tắt nội dung", None) == "Tóm tắt nội dung"
