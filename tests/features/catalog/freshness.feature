Feature: Catalog data freshness
  Cached catalog data expires, so the shopper sees a change (ADR-02).

  @REQ-17
  Scenario Outline: The shopper sees changed product data after 5 minutes or less
    Given the product "Blue mug" has the category "Kitchen" and the price 9.50 EUR
    And the price of "Blue mug" changes to 12.00 EUR
    When the shopper opens the <view> 5 minutes after the change
    Then the shopper sees the price "12.00 EUR" for "Blue mug"

    Examples:
      | view                               |
      | product list                       |
      | product list filtered by "Kitchen" |
      | product details of "Blue mug"      |
