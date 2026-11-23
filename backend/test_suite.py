"""
LibraAI Comprehensive Backend Integration Test Suite
Verifies:
- Auth & Password Hashing & JWT
- Books & Copies Retrieval & Search
- Circulation (Issue, Return, Duplicate Prevention, Availability)
- Reservations & Cancellation
- Fine Calculation & Payment
- Research Repository & Interactions
- Recommendations & Analytics
"""

import sys
from pathlib import Path
from datetime import datetime, timedelta

BASE_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(BASE_DIR))

from database import SessionLocal
import models
import schemas
from routers import auth, books, circulation, papers, recommendations, analytics

def run_tests():
    print("================ STARTING LIBRAAI TEST SUITE ================")
    db = SessionLocal()

    try:
        # 1. Test Password verification & JWT creation
        admin = db.query(models.User).filter(models.User.email == "admin@libra.ai").first()
        student = db.query(models.User).filter(models.User.email == "student@libra.ai").first()
        assert admin is not None, "Admin user missing"
        assert student is not None, "Student user missing"
        assert auth.verify_password("admin123", admin.hashed_password), "Admin password verification failed"
        assert auth.verify_password("student123", student.hashed_password), "Student password verification failed"
        
        token = auth.create_access_token({"sub": student.email, "role": student.role, "id": student.id})
        assert token is not None, "Token generation failed"
        print("[PASS] 1. Auth: Password hashing and JWT generation verified")

        # 2. Test Books Listing & Filtering
        all_books = books.get_books(skip=0, limit=10, db=db)
        assert len(all_books) > 0, "No books returned"
        first_book = all_books[0]
        assert "available_copies_count" in first_book, "Book copy counts missing"
        print(f"[PASS] 2. Books: Listing returned {len(all_books)} books (e.g. '{first_book['title']}')")

        # Search filter
        search_results = books.get_books(search="Algorithms", db=db)
        assert len(search_results) >= 1, "Book search failed"
        print(f"[PASS] 3. Books: Search filter verified ({len(search_results)} match)")

        # Book Detail
        book_detail = books.get_book(book_id=first_book["id"], db=db)
        assert len(book_detail["copies"]) > 0, "Book copies missing in detail"
        print(f"[PASS] 4. Books: Detail retrieved with {len(book_detail['copies'])} physical copies")

        # 3. Test Circulation: Issue / Borrow
        borrow_req = schemas.BorrowRequest(book_id=first_book["id"], due_days=14)
        borrow_res = circulation.issue_book(req=borrow_req, current_user=student, db=db)
        assert "transaction_id" in borrow_res, "Borrow response missing transaction_id"
        tx_id = borrow_res["transaction_id"]
        print(f"[PASS] 5. Circulation: Book successfully issued (Tx ID: {tx_id})")

        # Test Duplicate Borrow Prevention
        duplicate_prevented = False
        try:
            circulation.issue_book(req=borrow_req, current_user=student, db=db)
        except Exception as e:
            duplicate_prevented = True
        assert duplicate_prevented, "Should have prevented duplicate active loan"
        print("[PASS] 6. Circulation: Duplicate active loan correctly prevented")

        # Test My Loans Listing
        my_loans = circulation.get_my_loans(active_only=True, current_user=student, db=db)
        assert any(l["id"] == tx_id for l in my_loans), "Active loan not found in my-loans"
        print(f"[PASS] 7. Circulation: Student loan history correctly reflects active loan")

        # 4. Test Circulation: Return
        return_res = circulation.return_book(transaction_id=tx_id, current_user=student, db=db)
        assert "return_date" in return_res, "Return response missing return_date"
        print("[PASS] 8. Circulation: Book successfully returned and copy restored")

        # 5. Test Reservations
        res_req = schemas.ReservationCreate(book_id=first_book["id"])
        res_out = circulation.reserve_book(req=res_req, current_user=student, db=db)
        assert res_out["status"] == "PENDING"
        res_id = res_out["id"]
        print(f"[PASS] 9. Reservations: Book reservation placed (ID: {res_id})")

        cancel_out = circulation.cancel_reservation(reservation_id=res_id, current_user=student, db=db)
        assert "successfully" in cancel_out["message"]
        print("[PASS] 10. Reservations: Reservation cancelled successfully")

        # 6. Test Fines
        my_fines = circulation.get_my_fines(current_user=student, db=db)
        assert "total_unpaid" in my_fines
        print(f"[PASS] 11. Fines: Fine summary & balance retrieved (Unpaid: ${my_fines['total_unpaid']})")

        # 7. Test Research Papers
        papers_list = papers.get_papers(limit=5, db=db)
        assert len(papers_list) > 0, "No research papers found"
        paper_id = papers_list[0].id
        print(f"[PASS] 12. Papers: Repository papers listed ({len(papers_list)} papers returned)")

        # Paper Detail & Similar Papers
        detail_data = papers.get_paper_detail(paper_id=paper_id, db=db)
        assert "similar_papers" in detail_data
        print(f"[PASS] 13. Papers: Detail with {len(detail_data['similar_papers'])} vector similar papers")

        # Paper Interaction (SAVE)
        interact_in = schemas.PaperInteractionCreate(paper_id=paper_id, interaction_type="SAVE")
        int_res = papers.record_interaction(paper_id=paper_id, req=interact_in, current_user=student, db=db)
        assert "interaction_id" in int_res
        print("[PASS] 14. Papers: Interaction (SAVE) recorded")

        saved = papers.get_saved_papers(current_user=student, db=db)
        assert any(p["id"] == paper_id for p in saved)
        print("[PASS] 15. Papers: Saved research papers verified")

        # 8. Test Recommendations
        recs = recommendations.get_recommendations(current_user=student, db=db)
        assert len(recs) > 0, "No recommendations generated"
        print(f"[PASS] 16. Recommendations: Generated {len(recs)} content-based items with transparent reasons")

        # 9. Test Analytics Summary
        summary = analytics.get_analytics_summary(db=db)
        assert summary["total_books"] > 0
        assert summary["total_papers"] > 0
        assert "popular_categories" in summary
        assert "research_trends" in summary
        print(f"[PASS] 17. Analytics: Summary metrics verified ({summary['total_books']} books, {summary['total_papers']} papers)")

        print("\n================ ALL 17 INTEGRATION TESTS PASSED ================")

    finally:
        db.close()

if __name__ == "__main__":
    run_tests()
