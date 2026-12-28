from database import engine
from sqlalchemy import text
import models

def init_advanced_features():
    models.Base.metadata.create_all(bind=engine)
    dialect_name = engine.dialect.name

    with engine.connect() as conn:
        if dialect_name == "postgresql":
            # PostgreSQL Views
            conn.execute(text("""
                CREATE OR REPLACE VIEW vw_available_books AS
                SELECT b.id, b.title, b.year, c.name as category, count(bc.id) as available_copies
                FROM books b
                JOIN categories c ON b.category_id = c.id
                JOIN book_copies bc ON b.id = bc.book_id
                WHERE bc.available = TRUE
                GROUP BY b.id, b.title, b.year, c.name;
            """))

            conn.execute(text("""
                CREATE OR REPLACE VIEW vw_student_activity AS
                SELECT u.id as student_id, u.name, count(bt.id) as total_borrowed
                FROM users u
                LEFT JOIN borrow_transactions bt ON u.id = bt.student_id
                WHERE u.role = 'student'
                GROUP BY u.id, u.name;
            """))

            conn.execute(text("""
                CREATE OR REPLACE VIEW vw_research_trends AS
                SELECT year, count(id) as paper_count
                FROM research_papers
                GROUP BY year
                ORDER BY year DESC;
            """))

            # PostgreSQL Trigger Function and Trigger
            conn.execute(text("""
                CREATE OR REPLACE FUNCTION fn_update_availability_on_return()
                RETURNS TRIGGER AS $$
                BEGIN
                    IF NEW.return_date IS NOT NULL AND OLD.return_date IS NULL THEN
                        UPDATE book_copies
                        SET available = TRUE, status = 'AVAILABLE'
                        WHERE id = NEW.copy_id;
                    END IF;
                    RETURN NEW;
                END;
                $$ LANGUAGE plpgsql;
            """))

            conn.execute(text("""
                DROP TRIGGER IF EXISTS trg_update_availability_on_return ON borrow_transactions;
                CREATE TRIGGER trg_update_availability_on_return
                AFTER UPDATE OF return_date ON borrow_transactions
                FOR EACH ROW
                EXECUTE FUNCTION fn_update_availability_on_return();
            """))

        else:
            # SQLite Views
            conn.execute(text("""
                CREATE VIEW IF NOT EXISTS vw_available_books AS
                SELECT b.id, b.title, b.year, c.name as category, count(bc.id) as available_copies
                FROM books b
                JOIN categories c ON b.category_id = c.id
                JOIN book_copies bc ON b.id = bc.book_id
                WHERE bc.available = 1
                GROUP BY b.id;
            """))

            conn.execute(text("""
                CREATE VIEW IF NOT EXISTS vw_student_activity AS
                SELECT u.id as student_id, u.name, count(bt.id) as total_borrowed
                FROM users u
                LEFT JOIN borrow_transactions bt ON u.id = bt.student_id
                WHERE u.role = 'student'
                GROUP BY u.id;
            """))

            conn.execute(text("""
                CREATE VIEW IF NOT EXISTS vw_research_trends AS
                SELECT year, count(id) as paper_count
                FROM research_papers
                GROUP BY year
                ORDER BY year DESC;
            """))

            # SQLite Trigger (drop & recreate to keep definition aligned with status column)
            conn.execute(text("DROP TRIGGER IF EXISTS trg_update_availability_on_return;"))
            conn.execute(text("""
                CREATE TRIGGER trg_update_availability_on_return
                AFTER UPDATE OF return_date ON borrow_transactions
                WHEN NEW.return_date IS NOT NULL AND OLD.return_date IS NULL
                BEGIN
                    UPDATE book_copies
                    SET available = 1, status = 'AVAILABLE'
                    WHERE id = NEW.copy_id;
                END;
            """))

        conn.commit()

    # Performance indexes (safe to run multiple times — IF NOT EXISTS)
    with engine.connect() as conn:
        indexes = [
            "CREATE INDEX IF NOT EXISTS idx_books_is_active ON books(is_active)",
            "CREATE INDEX IF NOT EXISTS idx_books_category_id ON books(category_id)",
            "CREATE INDEX IF NOT EXISTS idx_book_copies_book_id ON book_copies(book_id)",
            "CREATE INDEX IF NOT EXISTS idx_book_copies_available ON book_copies(available)",
            "CREATE INDEX IF NOT EXISTS idx_borrow_return_date ON borrow_transactions(return_date)",
            "CREATE INDEX IF NOT EXISTS idx_borrow_due_date ON borrow_transactions(due_date)",
            "CREATE INDEX IF NOT EXISTS idx_borrow_student_id ON borrow_transactions(student_id)",
            "CREATE INDEX IF NOT EXISTS idx_papers_year ON research_papers(year)",
            "CREATE INDEX IF NOT EXISTS idx_papers_domain_id ON research_papers(domain_id)",
            "CREATE INDEX IF NOT EXISTS idx_reservations_status ON reservations(status)",
            "CREATE INDEX IF NOT EXISTS idx_fines_status ON fines(status)",
            "CREATE INDEX IF NOT EXISTS idx_paper_interactions_paper_id ON paper_interactions(paper_id)",
        ]
        for idx_sql in indexes:
            try:
                conn.execute(text(idx_sql))
            except Exception:
                pass  # Index may already exist in a different form
        conn.commit()
    print(f"Advanced DBMS features initialized successfully for {dialect_name}.")

if __name__ == "__main__":
    init_advanced_features()
