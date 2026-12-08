Feature: Daily backup of the catalog
  The backup service writes 1 copy of the SQLite file each day.
  The copy has no order rows. The service keeps the newest 7 copies.

  @REQ-18
  Scenario: Daily backup has no orders
    Given the database holds 5 products and 2 orders
    When the daily backup runs
    Then 1 new copy exists and it holds 5 products and 0 orders

  @REQ-19
  Scenario: Old copies are deleted
    Given 7 backup copies exist
    When the daily backup writes the 8th copy
    Then 7 copies remain and the oldest copy is gone
