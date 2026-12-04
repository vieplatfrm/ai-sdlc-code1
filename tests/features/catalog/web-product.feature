Feature: Product details web page

  @REQ-07 @REQ-16
  Scenario: The shopper opens one product
    Given the product "Blue mug" has a price, a description, an image and the categories "Kitchen" and "Gifts"
    When the shopper opens the product page of "Blue mug"
    Then the response status is 200
    And the page shows the name, the price, the description and the image of "Blue mug"
    And the page shows the categories "Kitchen" and "Gifts"

  @REQ-07
  Scenario: The shopper follows the product name in the list
    Given the product "Blue mug" has a price, a description, an image and the categories "Kitchen" and "Gifts"
    And the shopper sees page 1 of the product list page
    When the shopper follows the "Blue mug" link
    Then the response status is 200
    And the page shows the categories "Kitchen" and "Gifts"

  @REQ-08
  Scenario: A product without an image shows a placeholder on its page
    Given the product "Plain cup" has no image
    When the shopper opens the product page of "Plain cup"
    Then the page shows the placeholder image for "Plain cup"
    And the placeholder image file loads

  @REQ-09
  Scenario: The shopper opens a product page that does not exist
    Given the catalog has no product with the ID "999"
    When the shopper opens the product page with the ID "999"
    Then the response status is 404
    And the page shows "Product not found"

  @REQ-07
  Scenario Outline: The product page is accessible and fits the screen
    Given the product "Blue mug" has a price, a description, an image and the categories "Kitchen" and "Gifts"
    When a browser <width> pixels wide opens the product page of "Blue mug"
    Then the axe check shows 0 WCAG 2.2 AA errors
    And the page has no horizontal scroll

    Examples:
      | width |
      | 360   |
      | 1280  |
