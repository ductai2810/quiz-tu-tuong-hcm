# Quiz 100 Câu Tư Tưởng Hồ Chí Minh (Phong cách Wayground / Quizizz)

Ứng dụng web ôn tập và thi thử **100 câu hỏi trắc nghiệm môn Tư tưởng Hồ Chí Minh** với các tính năng luyện tập tương tự **Wayground (Quizizz) Practice**.

## Tính năng nổi bật

- **Đủ 100 câu hỏi chuẩn kèm mẹo nhớ (`note`)**: Phân theo 4 nhóm: `Lý luận`, `Điền từ`, `Mốc năm`, `Tác phẩm`.
- **Chế độ Luyện tập kiểu Quizizz / Wayground**:
  - Chấm điểm theo tốc độ (tối đa 1000 điểm/câu) + **Chuỗi Streak** liên tiếp.
  - **4 Power-ups trợ giúp** (mở khóa hoặc dùng trực tiếp): `50/50` (loại 2 đáp án sai), `x2 Điểm`, `Đóng băng thời gian`, và `Cứu mạng` (chọn lại khi trả lời sai).
  - Thanh đếm giờ từng câu (tùy chọn 20s / 30s / 45s / Không giới hạn).
  - Phản hồi tức thì kèm **Mẹo nhớ / Cảnh báo bẫy** sau mỗi câu.
  - Âm thanh phản hồi tích hợp sẵn bằng Web Audio API (có nút bật/tắt).
  - **Redemption (Làm lại câu sai cuối lượt)** để gỡ điểm và nhớ ngay các câu vừa nhầm.
- **Chế độ Thi thử bấm giờ**: Làm liên tục không hiện đáp án ngay, bảng điều hướng câu hỏi, đánh dấu câu phân vân, nộp bài quy đổi thang điểm 10.
- **Lọc linh hoạt**: Chọn theo chủ đề (`Lý luận`, `Điền từ`, `Mốc năm`, `Tác phẩm`), theo khoảng câu (`1–50`, `51–100`, `1–100`), hoặc ôn riêng **Kho câu làm sai** và **Câu đã đánh dấu**.
- **Tra cứu & Flashcard 100 câu**: Tìm kiếm tức thì câu hỏi, đáp án, lọc riêng các câu có ghi chú `"Bẫy"`, và luyện lật thẻ Flashcard.
- **Lưu tiến độ trên trình duyệt (`localStorage`)**: Lưu câu đã thuộc, câu làm sai, điểm cao nhất và lịch sử làm bài; hỗ trợ nhập/xuất file `.json`.

## Cấu trúc thư mục

```text
quiz-tu-tuong-hcm/
├── index.html        # Giao diện chính
├── styles.css        # CSS responsive (4 ô đáp án màu đặc trưng, không phụ thuộc CDN)
├── js/
│   ├── questions.js  # Bộ 100 câu hỏi đầy đủ
│   └── app.js        # Logic Quizizz Practice, Thi thử, Power-ups, Audio, Tra cứu & Flashcards
└── README.md
```
