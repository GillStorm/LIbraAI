from database import engine
from sqlalchemy import text
import models

def init_advanced_features():
    models.Base.metadata.create_all(bind=engine)
    with engine.connect() as conn:
        # Create View: Available Books
        conn.execute(text("""
            CREATE VIEW IF NOT EXISTS vw_available_books AS
            SELECT b.id, b.title, b.year, c.name as category, count(bc.id) as available_copies
            FROM books b
            JOIN categories c ON b.category_id = c.id
            JOIN book_copies bc ON b.id = bc.book_id
            WHERE bc.available = 1
            GROUP BY b.id;
        """))
        
        # Create View: Student Activity
        conn.execute(text("""
            CREATE VIEW IF NOT EXISTS vw_student_activity AS
            SELECT u.id as student_id, u.name, count(bt.id) as total_borrowed
            FROM users u
            LEFT JOIN borrow_transactions bt ON u.id = bt.student_id
            WHERE u.role = 'student'
            GROUP BY u.id;
        """))
        
        # Create View: Research Trends
        conn.execute(text("""
            CREATE VIEW IF NOT EXISTS vw_research_trends AS
            SELECT year, count(id) as paper_count
            FROM research_papers
            GROUP BY year
            ORDER BY year DESC;
        """))
        
        # Create Trigger: Auto-update book availability on return (SQLite syntax)
        # Note: SQLite triggers operate on INSERT/UPDATE/DELETE. 
        # When return_date is updated, we make copy available again.
        conn.execute(text("""
            CREATE TRIGGER IF NOT EXISTS trg_update_availability_on_return
            AFTER UPDATE OF return_date ON borrow_transactions
            WHEN NEW.return_date IS NOT NULL AND OLD.return_date IS NULL
            BEGIN
                UPDATE book_copies
                SET available = 1
                WHERE id = NEW.copy_id;
            END;
        """))

        conn.commit()
    print("Advanced DBMS features initialized successfully.")

if __name__ == "__main__":
    init_advanced_features()
