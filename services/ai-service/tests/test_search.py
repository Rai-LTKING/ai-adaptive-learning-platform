from app.rag.retrieve import Hit, has_relevant_source, relevant_hits
from app.rag.snippets import contains_all, distinctive_terms, find_matches, fold, highlight_terms, make_snippet, query_terms
from app.routes.search import group_results, search_hits


def hit(point: str, dense: float | None, bm25: float | None = None, rank: int | None = None, **kw) -> Hit:
    base = dict(point_id=point, text=kw.pop("text", "nội dung"), course_id="c1", lesson_id=kw.pop("lesson_id", "l1"),
                material_id=kw.pop("material_id", None), source_type=kw.pop("source_type", "LESSON_CONTENT"),
                source_title=kw.pop("source_title", "Nội dung bài"), lesson_title="Bài 1", file_url=None, page=None, chunk_index=0)
    return Hit(**base, dense_score=dense, sparse_score=bm25, sparse_rank=rank, **kw)


def test_fold_keeps_length_and_removes_vietnamese_accents():
    text = "Đánh giá Engagement đúng hạn"
    assert len(fold(text)) == len(text)
    assert fold(text) == "danh gia engagement dung han"


def test_query_terms_drop_stopwords_and_duplicates():
    assert query_terms("Engagement là gì và engagement tính thế nào?") == ["engagement", "tính"]
    assert query_terms("LRS dùng để làm gì?") == ["lrs"]


def test_matches_ignore_accents_and_case():
    spans = find_matches("Điểm Engagement được tính trên 14 ngày", ["diem", "ENGAGEMENT"])
    assert spans == [(0, 4), (5, 15)]


def test_snippet_centres_on_first_match_without_cutting_words():
    text = ("mở đầu " * 60) + "Learning Record Store lưu các statement xAPI." + (" kết thúc" * 60)
    snippet, highlights = make_snippet(text, ["statement"], width=120)
    assert snippet.startswith("…") and snippet.endswith("…")
    assert "statement" in snippet
    start, end = highlights[0]
    assert snippet[start:end] == "statement"
    assert len(snippet) <= 125


def test_relevance_gate_uses_cosine_and_keywords(monkeypatch):
    assert not has_relevant_source([])
    assert has_relevant_source([hit("a", 0.83)])                     # ngữ nghĩa rất gần
    assert has_relevant_source([hit("a", 0.79, bm25=12.0, rank=1)])  # hơi gần + khớp từ khóa đặc trưng
    assert not has_relevant_source([hit("a", 0.79, bm25=5.0, rank=1)])
    assert not has_relevant_source([hit("a", 0.75, bm25=30.0, rank=1)])


def test_short_keyword_question_passes_when_every_term_is_in_a_close_chunk():
    lrs = hit("a", 0.789, bm25=6.8, rank=1, text="Các statement được lưu trong một kho gọi là LRS (Learning Record Store).")
    assert not has_relevant_source([lrs])                        # BM25 tuyệt đối của câu 1 từ khóa thấp
    assert has_relevant_source([lrs], "LRS là gì?")
    assert not has_relevant_source([lrs], "BMI là gì?")          # từ khóa không có trong tài liệu
    assert not has_relevant_source([hit("a", 0.77, text="LRS")], "LRS là gì?")  # quá xa về nghĩa
    assert contains_all("Điểm Engagement (0–100)", ["diem", "engagement"])
    assert not contains_all("Engagements", ["engagement"])      # khớp nguyên từ


def test_code_and_acronym_questions_pass_on_keyword_evidence():
    chunk = "REST API dùng GET để đọc. Mã 200 là thành công, 401 là chưa xác thực, 403 là không có quyền."
    codes = hit("a", 0.41, bm25=4.0, rank=1, text=chunk)  # MiniLM: cosine thấp với câu toàn mã số
    assert has_relevant_source([codes], "Mã 401 và 403 khác nhau thế nào?")
    assert not has_relevant_source([codes], "Mã 418 là gì?")                      # mã không có trong tài liệu
    assert not has_relevant_source([codes])                                       # không có câu hỏi thì không đoán
    assert not has_relevant_source([hit("a", 0.41, bm25=4.0, rank=7, text=chunk)], "Mã 401 và 403 khác nhau thế nào?")
    assert has_relevant_source([hit("a", 0.41, bm25=4.0, rank=2, text="Dùng JWT cho REST API.")], "JWT và REST liên quan gì?")
    assert distinctive_terms("Mã 401 và JWT, phiên bản 3.11?") == ["401", "jwt", "3.11"]


def test_relevant_hits_cut_the_weak_tail():
    hits = [hit("a", 0.86), hit("b", 0.84), hit("c", 0.77), hit("d", 0.70, bm25=20, rank=1)]
    kept = [h.point_id for h in relevant_hits(hits)]
    assert kept == ["a", "b", "d"]  # c quá xa top; d giữ vì khớp từ khóa hạng 1
    assert relevant_hits([hit("x", 0.74)]) == []


def test_search_groups_one_result_per_source():
    hits = [
        hit("a", 0.86, text="Engagement Score gồm năm thành phần", lesson_id="l1"),
        hit("b", 0.85, text="Trọng số engagement", lesson_id="l1"),
        hit("c", 0.84, text="Heatmap hoạt động", lesson_id="l2", source_title="Nội dung bài 2"),
    ]
    results = group_results(hits, ["engagement"], {"c1": "Khóa demo"}, limit=10)
    assert [r["lesson_id"] for r in results] == ["l1", "l2"]
    assert results[0]["matches"] == 2 and results[0]["course_title"] == "Khóa demo"
    assert results[0]["snippet"][results[0]["highlights"][0][0]:results[0]["highlights"][0][1]] == "Engagement"


def test_highlight_prefers_phrases_and_distinctive_words():
    terms = highlight_terms("làm sao để giảng viên không bị làm phiền bởi quá nhiều cảnh báo")
    assert "giảng viên" in terms and "cảnh báo" in terms
    assert "báo" not in terms and "viên" not in terms
    assert "phiền bởi" not in terms
    assert highlight_terms("LRS dùng để làm gì?") == ["lrs"]
    assert "engagement" in highlight_terms("Engagement Score tính thế nào")


def test_search_falls_back_to_exact_keywords_for_short_queries():
    """Ô tìm kiếm: "RAG" / "biến trong" có cosine thấp nhưng tài liệu chứa đúng các từ đó thì vẫn phải ra kết quả."""
    rag = hit("a", 0.72, bm25=3.1, rank=1, text="RAG gồm ba bước: truy xuất, tăng cường và sinh câu trả lời.", lesson_id="l4")
    other = hit("b", 0.74, text="Embedding biến văn bản thành vector.", lesson_id="l3")
    assert relevant_hits([rag, other], "RAG") == []              # cổng của AI Tutor vẫn chặt như cũ
    assert [h.point_id for h in search_hits([rag, other], "RAG")] == ["a"]
    variables = hit("c", 0.70, bm25=2.0, rank=2, text="Biến gán trong hàm là biến cục bộ.")
    assert [h.point_id for h in search_hits([variables], "bien trong")] == ["c"]  # không dấu vẫn khớp
    assert search_hits([variables], "vòng lặp") == []           # từ khóa không có trong đoạn
    assert search_hits([hit("d", 0.70, text="RAG")], "RAG") == []  # không nằm trong kết quả từ khóa (BM25)
    results = group_results([rag, other], ["rag"], {"c1": "AI"}, limit=5, query="RAG")
    assert [r["lesson_id"] for r in results] == ["l4"]
