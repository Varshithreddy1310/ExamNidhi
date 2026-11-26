# ExamNidhi — Project Enhancement & Architecture Report
**AI Doubt Assistance & Question Paper Intelligence Upgrade (v2.0)**

---

## 1. Executive Summary
**ExamNidhi** was created to address a common problem faced by university students: preparing for semester exams using Previous Year Questions (PYQs). 

While the initial version of ExamNidhi allowed students to manually browse and download past paper PDFs, finding relevant questions on specific topics required opening dozens of documents.

In this update, ExamNidhi has been upgraded into an **AI-powered academic platform**. Students can now ask questions in natural language and receive grounded explanations based directly on verified past exam papers from their college, complete with citations and links to the original PDFs.

---

## 2. Before vs. After Comparison

| Feature / Aspect | Before (Version 1.0) | After (Version 2.0 Update) |
|---|---|---|
| **Student Experience** | Passive document repository; students manually downloaded PDFs. | Interactive academic assistant; students ask doubts and get answers grounded in real PYQs. |
| **Search Method** | Strict manual folder navigation: Year $\rightarrow$ Branch $\rightarrow$ Semester $\rightarrow$ Subject. | **Smart Search**: Combines keyword search (for exact terms like "DFA") and conceptual search (for queries like "how does deadlock prevention work"). |
| **Similar Questions** | None; required reading through every past paper manually. | **One-Click Similar Finder**: Instantly finds questions asked in other years on the same concept. |
| **Practice Questions** | Only static past exam papers. | **Practice Generator**: Creates novel practice questions modeled on past papers with model answers. |
| **Exam Intelligence** | None. Students had to guess what was important. | **PYQ Intelligence**: Automatically detects repeated questions across years and shows the most frequent topics. |
| **Login Experience** | Confusing separate "Admin Login" and "Student Login" buttons with color/contrast issues. | **Single Unified Login Portal** with high-contrast buttons for both dark and light modes. |
| **Operating Cost** | Free hosting (Render, MongoDB, Vercel). | **100% Free**: Uses Google's free-tier AI with request pacing, incurring zero ongoing fees. |

---

## 3. Key Features Explained in Simple Terms

### 1. Grounded AI Doubt Chat
- A student can ask: *"Explain deadlock prevention with an example from our DBMS papers."*
- The system searches through approved question papers, locates matching questions, and provides a clear, step-by-step explanation.
- Every key point cites a real question paper (e.g., `[S1] DBMS 2024 Question 3(b)`), and students can click to view the actual PDF.
- The AI is strictly restricted from inventing fake questions or exam years.

### 2. Hybrid Smart Search
- Instead of relying only on exact word matches, the platform uses two complementary methods:
  - **Conceptual Search**: Converts questions into mathematical fingerprints (embeddings) to match queries by meaning even if different words are used.
  - **Keyword Search**: Catches exact acronyms and subject formulas (e.g., "3NF", "DFA", "TCP").
  - The results are combined so the most relevant questions always appear at the top.

### 3. One-Click Similar Question Finder
- Next to each question, students can click **"Find Similar"**.
- The system compares the question's digital fingerprint against all past papers and displays how that topic was asked in other years—loading in milliseconds without consuming AI quota.

### 4. Practice Question Generator
- Students can enter a topic (e.g., "CPU Scheduling") and click **"Generate 5 Questions"**.
- The system generates 5 realistic practice questions inspired by real college exam questions, with collapsible model answers.

### 5. PYQ Intelligence & Repeat Trends
- Automatically identifies questions that were asked across multiple years (e.g., *"Asked in 2021, 2023, and 2025"*).
- Shows a list of the most repeated topics in each subject so students know where to focus their preparation.

### 6. Admin Paper Preparation
- When an administrator approves an uploaded paper, they click **"Prepare for AI"**.
- The system automatically extracts all question numbers, marks, and text, and indexes them for the doubt chat.
- A bulk **"Prepare All"** button allows preparing the entire backlog with a single click.

---

## 4. How the System Works Behind the Scenes

1. **Document Ingestion**:
   - The server downloads the approved PDF and checks its formatting.
   - It reads the text locally. If the paper is a scanned image, it sends it to Google's vision AI to recognize the printed text cleanly.
2. **Deduplication**:
   - Each extracted question is given a digital fingerprint (SHA-256 hash). If a paper is re-uploaded, duplicate questions are automatically prevented.
3. **High-Speed Matching**:
   - All approved questions' fingerprints are kept in memory on the server, allowing instant similarity lookups without delays.
4. **Anti-Hallucination Guardrails**:
   - The AI assistant is only allowed to reference specific source tags (`[S1]`, `[S2]`) provided by the server. Any tag not matching a real document in the database is automatically removed before displaying to the student.
5. **Cost Protection**:
   - A rate limiter paces requests to stay safely below Google's free-tier rate limits, keeping the system free to operate on student hosting.

---

## 5. Summary of New APIs (Backend Endpoints) Added

| Route | Access | Purpose in Simple Terms |
|---|---|---|
| `POST /api/ai/chat` | Students & Admins | Solves student doubts using verified past questions as sources. |
| `GET /api/ai/chats` | Students & Admins | Retrieves previous chat sessions so students can continue studying. |
| `DELETE /api/ai/chats/:id`| Students & Admins | Deletes an old study session. |
| `POST /api/ai/similar` | Students & Admins | Finds similar past questions across different years. |
| `POST /api/ai/practice` | Students & Admins | Generates 5 new practice exam questions with model answers. |
| `GET /api/ai/insights` | Students & Admins | Reports repeated question clusters and top topics for a subject. |
| `GET /api/ai/filters` | Students & Admins | Provides dropdown filters for available subjects, branches, and years. |
| `POST /api/ai/papers/:id/process` | Admin Only | Extracts and indexes questions from an approved question paper. |
| `POST /api/ai/papers/process-all` | Admin Only | Sequentially processes all un-indexed papers in the background. |

---

## 6. Academic Integrity & Safety

- **Verified Papers Only**: Unapproved student uploads are strictly locked out of the AI search. Only faculty/admin-approved papers can be retrieved.
- **Privacy by Design**: Student personal details (names, emails, passwords) are never sent to external AI services. Only the question text is processed.
- **Privacy Banner**: A visible banner informs students that questions are processed by AI and advises them not to input personal confidential data.

---

## 7. Conclusion
The upgraded ExamNidhi platform transforms a basic digital file archive into an active, intelligent learning companion. It saves students time during exam preparation, provides factual syllabus insights, and maintains academic integrity with zero cloud subscription expenses.

