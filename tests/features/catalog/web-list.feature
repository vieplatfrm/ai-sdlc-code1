Feature: Product list web page

  @REQ-01 @REQ-04
  Scenario Outline: The product list page is in pages of 20 products
    Given the catalog has <total> products
    When the shopper opens page <page> of the product list page
    Then the response status is 200
    And the page shows <shown> products
    And the page shows "Page <page> of <pages>"

    Examples:
      | total | page | shown | pages |
      | 5     | 1    | 5     | 1     |
      | 20    | 1    | 20    | 1     |
      | 45    | 1    | 20    | 3     |
      | 45    | 3    | 5     | 3     |

  @REQ-02 @REQ-16
  Scenario: Each product on the page shows its name, price and image
    Given the catalog has the product "Blue mug" with the price 9.5 EUR and an image
    When the shopper opens the product list page
    Then the page shows "Blue mug", "9.50 EUR" and the image "/static/blue-mug.png"

  @REQ-02
  Scenario: A product name with HTML shows as text
    Given the catalog has the product "<script>alert(1)</script>" with the price 1 EUR and an image
    When the shopper opens the product list page
    Then the page shows "&lt;script&gt;alert(1)&lt;/script&gt;"
    And the page has no script element

  @REQ-03
  Scenario: The product list page is sorted by name
    Given the catalog has the products "Cup", "Apron" and "Bowl"
    When the shopper opens the product list page
    Then the page shows the products in the order "Apron", "Bowl", "Cup"

  @REQ-04
  Scenario: The shopper follows the next page link
    Given the catalog has 45 products
    And the shopper sees page 1 of the product list page
    When the shopper follows the "Next page" link
    Then the page shows products 21 to 40 in the sort order
    And the page controls have an accessible label

  @REQ-05
  Scenario: The shopper asks for a page that does not exist
    Given the catalog has 45 products
    When the shopper opens page 9 of the product list page
    Then the response status is 404
    And the page shows "Page not found"

  @REQ-06
  Scenario: The catalog is empty
    Given the catalog has 0 products
    When the shopper opens the product list page
    Then the response status is 200
    And the page shows "No products yet"

  @REQ-08
  Scenario: A product without an image shows a placeholder
    Given the product "Plain cup" has no image
    When the shopper opens the product list page
    Then the page shows the placeholder image for "Plain cup"
    And the placeholder image file loads

  @REQ-04
  Scenario Outline: The product list page is accessible and fits the screen
    Given the catalog has 45 products
    When a browser <width> pixels wide opens page 2 of the product list page
    Then the axe check shows 0 WCAG 2.2 AA errors
    And the page has no horizontal scroll

    Examples:
      | width |
      | 360   |
      | 1280  |
