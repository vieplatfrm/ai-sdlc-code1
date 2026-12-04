Feature: Category filter on the product list web page

  @REQ-10
  Scenario: The page shows the categories that have products
    Given the category "Kitchen" has 3 products
    And the category "Garden" has 0 products
    When the shopper opens the product list page
    Then the page lets the shopper choose the category "Kitchen"
    And the page does not let the shopper choose the category "Garden"

  @REQ-11
  Scenario: The shopper chooses one category
    Given the products "Blue mug" and "Pan" have the category "Kitchen"
    And the product "Rake" has the category "Garden"
    And the shopper sees page 1 of the product list page
    When the shopper follows the "Kitchen" link
    Then the response status is 200
    And the page shows the products "Blue mug" and "Pan" only
    And the page marks "Kitchen" as the chosen category

  @REQ-12
  Scenario Outline: A product with many categories shows in each of its categories
    Given the product "Blue mug" is in the categories "Kitchen" and "Gifts"
    When the shopper filters the product list page by "<category>"
    Then the page shows 1 products
    And the page shows "Blue mug"

    Examples:
      | category |
      | Kitchen  |
      | Gifts    |

  @REQ-13
  Scenario: The filtered list is in pages of 20 products
    Given the category "Kitchen" has 25 products
    When the shopper filters the product list page by "Kitchen"
    Then the page shows products 1 to 20 in the sort order
    And the page shows "Page 1 of 2"

  @REQ-13
  Scenario: The next page link keeps the filter
    Given the category "Kitchen" has 25 products
    And the product "Rake" has the category "Garden"
    And the shopper filters the product list page by "Kitchen"
    When the shopper follows the "Next page" link
    Then the page shows products 21 to 25 in the sort order
    And the page shows "Page 2 of 2"

  @REQ-14
  Scenario: The shopper clears the filter
    Given the category "Kitchen" has 3 products
    And the product "Rake" has the category "Garden"
    And the shopper filters the product list page by "Kitchen"
    When the shopper follows the "Clear filter" link
    Then the response status is 200
    And the page shows 4 products
    And the page shows "Page 1 of 1"

  @REQ-15
  Scenario Outline: The shopper filters by a category with no products
    Given the category "Kitchen" has 3 products
    And the category "Garden" has 0 products
    When the shopper filters the product list page by "<category>"
    Then the response status is 200
    And the page shows 0 products
    And the page shows "No products in this category"

    Examples:
      | category |
      | Toys     |
      | Garden   |

  @REQ-11
  Scenario Outline: The filtered list page is accessible and fits the screen
    Given the category "Kitchen" has 25 products
    When a browser <width> pixels wide opens the product list page filtered by "Kitchen"
    Then the axe check shows 0 WCAG 2.2 AA errors
    And the page has no horizontal scroll

    Examples:
      | width |
      | 360   |
      | 1280  |
