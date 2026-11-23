import sqlite3
from pathlib import Path

db_path = Path(__file__).resolve().parent / "libraai.db"
conn = sqlite3.connect(db_path)
c = conn.cursor()

def add_col_if_missing(table, col, col_def):
    existing_cols = [r[1] for r in c.execute(f"PRAGMA table_info({table})").fetchall()]
    if col not in existing_cols:
        print(f"Adding {table}.{col}...")
        c.execute(f"ALTER TABLE {table} ADD COLUMN {col} {col_def}")

# Users
add_col_if_missing("users", "role_id", "INTEGER")
add_col_if_missing("users", "department", "VARCHAR")
add_col_if_missing("users", "phone", "VARCHAR")
add_col_if_missing("users", "join_date", "DATETIME")
add_col_if_missing("users", "status", "VARCHAR DEFAULT 'active'")

# Books
add_col_if_missing("books", "publisher", "VARCHAR")
add_col_if_missing("books", "edition", "VARCHAR")
add_col_if_missing("books", "description", "TEXT")
add_col_if_missing("books", "is_active", "BOOLEAN DEFAULT 1")

# Book Copies
add_col_if_missing("book_copies", "barcode", "VARCHAR")
add_col_if_missing("book_copies", "status", "VARCHAR DEFAULT 'AVAILABLE'")
add_col_if_missing("book_copies", "location", "VARCHAR DEFAULT 'Main Stack'")

# Borrow Transactions
add_col_if_missing("borrow_transactions", "status", "VARCHAR DEFAULT 'BORROWED'")

# Research Papers
add_col_if_missing("research_papers", "type", "VARCHAR DEFAULT 'Conference Paper'")
add_col_if_missing("research_papers", "access_level", "VARCHAR DEFAULT 'PUBLIC'")
add_col_if_missing("research_papers", "domain_id", "INTEGER")

# Categories
add_col_if_missing("categories", "description", "VARCHAR")

# Authors
add_col_if_missing("authors", "email", "VARCHAR")
add_col_if_missing("authors", "bio", "TEXT")

conn.commit()

# Populate default barcodes and status for existing copies
copies = c.execute("SELECT id, book_id, available FROM book_copies").fetchall()
for cid, bid, avail in copies:
    status = "AVAILABLE" if avail else "BORROWED"
    barcode = f"LIB-{bid:04d}-{cid:04d}"
    c.execute("UPDATE book_copies SET barcode = ?, status = ? WHERE id = ? AND (barcode IS NULL OR barcode = '')", (barcode, status, cid))

conn.commit()
conn.close()
print("SQLite schema successfully updated with all columns and defaults!")
